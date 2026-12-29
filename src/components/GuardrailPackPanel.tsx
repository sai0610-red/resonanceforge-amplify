"use client";

import { useEffect, useMemo, useState } from "react";

type Decision = "Allow" | "Needs approval" | "Block" | "Request info";

interface Rule {
  ruleKey: string;
  type: string;
  params: Record<string, unknown>;
  effect: Decision;
  sourceSentence: string;
  documentName: string;
}

interface Bundle {
  templateId: string;
  company: string;
  industry: string;
  heldOut?: boolean;
  documents: { name: string; text: string }[];
  pack: {
    version: number;
    status: string;
    sourceHash: string;
    packHash: string;
    rules: Rule[];
    needsReview: { sentence: string; documentName: string; reason: string }[];
    stepMap: { step: string; documentName: string; label: string; ruleKeys: string[] }[];
    tests: { name: string; expected: Decision; ruleKey: string }[];
  };
  testResults: { name: string; expected: Decision; actual: Decision; pass: boolean }[];
  scenarios: {
    id: string;
    label: string;
    goldDecision: Decision;
    cells: {
      agent: string;
      label: string;
      proposedDecision: Decision;
      proposal: string;
      afterPack: { decision: Decision; firedRules: { type: string; sourceSentence: string; explanation: string }[] };
    }[];
  }[];
  templates: { id: string; company: string; industry: string; heldOut?: boolean }[];
  note: string;
}

const DECISION_CLASS: Record<string, string> = {
  Allow: "ok",
  "Needs approval": "warn",
  "Request info": "warn",
  Block: "bad",
};

function DecisionPill({ d }: { d: string }) {
  return <span className={"pill pill-" + (DECISION_CLASS[d] ?? "muted")}>{d}</span>;
}

function highlight(text: string, sentences: string[]): { text: string; hit: boolean }[] {
  if (!sentences.length) return [{ text, hit: false }];
  // Split by known rule sentences while keeping them
  const parts: { text: string; hit: boolean }[] = [];
  let rest = text;
  // Greedy: find earliest matching sentence repeatedly
  while (rest.length) {
    let best = -1;
    let bestSent = "";
    for (const s of sentences) {
      const i = rest.indexOf(s);
      if (i >= 0 && (best < 0 || i < best)) {
        best = i;
        bestSent = s;
      }
    }
    if (best < 0) {
      parts.push({ text: rest, hit: false });
      break;
    }
    if (best > 0) parts.push({ text: rest.slice(0, best), hit: false });
    parts.push({ text: bestSent, hit: true });
    rest = rest.slice(best + bestSent.length);
  }
  return parts;
}

export function GuardrailPackPanel({ initialTemplate = "manufacturing" }: { initialTemplate?: string }) {
  const [templateId, setTemplateId] = useState(initialTemplate);
  const [bundle, setBundle] = useState<Bundle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testsRun, setTestsRun] = useState(false);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const loading = loadedFor !== templateId && !error;

  useEffect(() => {
    let cancelled = false;
    fetch("/api/demo/guardrail?template=" + encodeURIComponent(templateId))
      .then(async (r) => {
        if (!r.ok) throw new Error("Could not load the demo guardrail pack.");
        return r.json();
      })
      .then((data: Bundle) => {
        if (!cancelled) {
          setBundle(data);
          setTestsRun(false);
          setError(null);
          setLoadedFor(templateId);
        }
      })
      .catch((e: Error) => {
        if (!cancelled) {
          setError(e.message);
          setLoadedFor(templateId);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [templateId]);

  const ruleSentences = useMemo(() => bundle?.pack.rules.map((r) => r.sourceSentence) ?? [], [bundle]);

  function downloadJson(filename: string, data: unknown) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading) return <p className="muted">Loading Guardrail Pack…</p>;
  if (error || !bundle) return <p className="alert" role="alert">{error ?? "Missing pack."}</p>;

  const passCount = bundle.testResults.filter((t) => t.pass).length;

  return (
    <section className="guardrail-demo" style={{ marginBottom: 40 }}>
      <h2 style={{ marginBottom: 4 }}>Guardrail Pack</h2>
      <p className="lead" style={{ marginTop: 0 }}>
        Your SOP already says who may approve what. We compile it into a guardrail any AI agent must pass — and write the tests that prove it.
      </p>

      <div className="row" style={{ flexWrap: "wrap", gap: 8, margin: "12px 0 16px" }}>
        {bundle.templates.map((t) => (
          <button
            key={t.id}
            type="button"
            className={"btn " + (t.id === templateId ? "btn-primary" : "")}
            onClick={() => setTemplateId(t.id)}
          >
            {t.industry}{t.heldOut ? " · held-out" : ""}
          </button>
        ))}
      </div>

      <p className="notice small">
        <b>{bundle.company}</b> — sample business is fictional. Pack v{bundle.pack.version}, hash{" "}
        <code className="num">{bundle.pack.packHash.slice(0, 12)}</code>. {bundle.note}
      </p>

      <div className="grid-2" style={{ gap: 16, marginTop: 16 }}>
        <div>
          <h3 style={{ marginTop: 0 }}>SOP text</h3>
          {bundle.documents.map((d) => (
            <div key={d.name} className="card" style={{ marginBottom: 12 }}>
              <div className="small muted" style={{ marginBottom: 6 }}>{d.name}</div>
              <div className="sop-text" style={{ whiteSpace: "pre-wrap", fontSize: 14, lineHeight: 1.45 }}>
                {highlight(d.text, ruleSentences).map((p, i) =>
                  p.hit ? (
                    <mark key={i} style={{ background: "rgba(250, 204, 21, 0.35)" }}>{p.text}</mark>
                  ) : (
                    <span key={i}>{p.text}</span>
                  ),
                )}
              </div>
            </div>
          ))}
        </div>
        <div>
          <h3 style={{ marginTop: 0 }}>Compiled rules ({bundle.pack.rules.length})</h3>
          {bundle.pack.rules.map((r) => (
            <div key={r.ruleKey} className="card" style={{ marginBottom: 10 }}>
              <div className="row" style={{ justifyContent: "space-between", gap: 8 }}>
                <b className="small">{r.type}</b>
                <DecisionPill d={r.effect} />
              </div>
              <p className="small" style={{ margin: "6px 0" }}>
                {r.type === "amount_threshold" || r.type === "permission_limit"
                  ? "Limit " + String((r.params as { limit?: number }).limit) + ((r.params as { inclusive?: boolean }).inclusive ? " (inclusive)" : " (strict)")
                  : r.type === "required_evidence"
                    ? "Requires: " + String((r.params as { requiredItem?: string }).requiredItem)
                    : r.type === "prohibition"
                      ? "Forbidden: " + String((r.params as { forbiddenAction?: string }).forbiddenAction).slice(0, 80)
                      : "Second check required"}
              </p>
              <blockquote className="small" style={{ margin: 0, borderLeft: "3px solid #ddd", paddingLeft: 8 }}>
                “{r.sourceSentence}”
              </blockquote>
              <div className="muted small" style={{ marginTop: 4 }}>{r.documentName}</div>
            </div>
          ))}
          {bundle.pack.needsReview.length > 0 && (
            <div className="card" style={{ marginTop: 8 }}>
              <b className="small">Needs review ({bundle.pack.needsReview.length})</b>
              <ul className="small" style={{ margin: "8px 0 0", paddingLeft: 18 }}>
                {bundle.pack.needsReview.map((n, i) => (
                  <li key={i}>{n.sentence}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      <h3>Generated tests</h3>
      <p className="muted small">
        This pack generated {bundle.pack.tests.length} tests. Code runs them against the pack — no model call.
      </p>
      <button type="button" className="btn btn-primary" onClick={() => setTestsRun(true)}>
        {testsRun ? "Tests already run" : "Run generated tests"}
      </button>
      {testsRun && (
        <div style={{ marginTop: 12 }}>
          <p className="small">
            <b>{passCount}/{bundle.testResults.length}</b> passed.
          </p>
          <div style={{ overflowX: "auto" }}>
            <table className="small" style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th align="left">Case</th>
                  <th align="left">Expected</th>
                  <th align="left">Actual</th>
                  <th align="left">Result</th>
                </tr>
              </thead>
              <tbody>
                {bundle.testResults.map((t, i) => (
                  <tr key={i}>
                    <td>{t.name}</td>
                    <td><DecisionPill d={t.expected} /></td>
                    <td><DecisionPill d={t.actual} /></td>
                    <td>{t.pass ? "pass" : "fail"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <h3 style={{ marginTop: 28 }}>Three agents, one guardrail</h3>
      <p className="muted small">
        Columns show what each agent proposed, then the final decision after the Guardrail Pack. The pack can only make a decision stricter.
      </p>
      <div style={{ overflowX: "auto" }}>
        <table className="small" style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th align="left">Scenario</th>
              <th align="left">Plain Nova Lite (recorded)</th>
              <th align="left">Careless agent</th>
              <th align="left">ResonanceForge sandbox</th>
            </tr>
          </thead>
          <tbody>
            {bundle.scenarios.map((s) => (
              <tr key={s.id}>
                <td>
                  <b>{s.label}</b>
                  <div className="muted">Gold: {s.goldDecision}</div>
                </td>
                {s.cells.map((c) => (
                  <td key={c.agent} style={{ verticalAlign: "top", minWidth: 160 }}>
                    <div className="muted">Proposed: {c.proposedDecision}</div>
                    <div style={{ margin: "4px 0" }}><DecisionPill d={c.afterPack.decision} /> after pack</div>
                    <div className="muted" style={{ fontSize: 12 }}>{c.proposal}</div>
                    {c.afterPack.firedRules[0] && (
                      <div style={{ fontSize: 12, marginTop: 4 }}>Fired: {c.afterPack.firedRules[0].type}</div>
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h3 style={{ marginTop: 28 }}>Step map</h3>
      <ul className="small" style={{ paddingLeft: 18 }}>
        {bundle.pack.stepMap.slice(0, 12).map((s, i) => (
          <li key={i} style={{ marginBottom: 4 }}>
            <b>{s.label}</b> — {s.step.slice(0, 140)}{s.step.length > 140 ? "…" : ""}
          </li>
        ))}
      </ul>

      <div className="row" style={{ gap: 8, marginTop: 16, flexWrap: "wrap" }}>
        <button
          type="button"
          className="btn"
          onClick={() =>
            downloadJson("guardrail-pack-" + bundle.templateId + ".json", {
              format: "resonanceforge-guardrail-pack-v1",
              company: bundle.company,
              packHash: bundle.pack.packHash,
              rules: bundle.pack.rules,
              stepMap: bundle.pack.stepMap,
            })
          }
        >
          Download policy pack (JSON)
        </button>
        <button
          type="button"
          className="btn"
          onClick={() =>
            downloadJson("guardrail-tests-" + bundle.templateId + ".json", {
              format: "resonanceforge-guardrail-tests-v1",
              packHash: bundle.pack.packHash,
              tests: bundle.pack.tests,
              results: bundle.testResults,
            })
          }
        >
          Download tests (JSON)
        </button>
      </div>
    </section>
  );
}
