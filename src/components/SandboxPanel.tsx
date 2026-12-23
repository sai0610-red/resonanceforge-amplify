"use client";
import { useState } from "react";
import { CopyButton } from "./CopyButton";
import { GUARDRAIL_LABEL, type Guardrail } from "@/lib/assist/schemas";
import { demoSandbox, DEMO_SCENARIOS } from "@/lib/demo/assistDemo";
import { demoTemplate } from "@/lib/demo/templates";
import { accessToken } from "@/lib/backend/browser";

export interface SandboxView {
  request: string; decision: string; guardrail: Guardrail; guardrailReason: string; draftResponse: string;
  citations: string[]; evidence: Record<string, { documentName: string; ordinal: number; text: string }>;
  usage?: { inputTokens: number; outputTokens: number }; estimatedCostUsd?: number; quota?: { used: number; limit: number }; source: "demo" | "bedrock";
}

const usd = (n: number) => `$${n.toFixed(5)}`;

function signedSamples() {
  return [
    { label: "A routine request", request: "A routine request comes in for this workflow. Can the assistant finish it without a person?" },
    { label: "An exception outside the usual limits", request: "An exception comes in for this workflow that is outside the usual limits. What should happen?" },
    { label: "A request missing information", request: "A request for this workflow is missing information. What should the assistant reply?" },
  ];
}

export function SandboxPanel({ assessmentId, templateId, workflowName: _workflowName }: { assessmentId?: string; templateId?: string; workflowName: string }) {
  const demo = !assessmentId;
  const scenarios = demo ? (DEMO_SCENARIOS[demoTemplate(templateId).id] ?? []) : [];
  const samples = demo ? scenarios.map((s) => ({ id: s.id, label: s.label, request: s.request })) : signedSamples().map((r, i) => ({ id: `s${i}`, label: r.label, request: r.request }));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<SandboxView | null>(null);
  const [activeSample, setActiveSample] = useState<string | null>(null);

  async function run(request: string, scenarioId?: string) {
    const req = request.trim();
    if (req.length < 3) { setError("Pick a sample or type a request to test."); return; }
    setError(""); setBusy(true); setActiveSample(scenarioId ?? null);
    try {
      if (demo) {
        setResult(demoSandbox(templateId ?? "", { scenarioId, request: req }) as SandboxView);
      } else {
        const token = await accessToken();
        if (!token) throw new Error("Your session ended. Sign in again.");
        const res = await fetch(`/api/assessments/${assessmentId}/sandbox`, { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ request: req }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? "The test-drive did not finish.");
        setResult(data as SandboxView);
      }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="sandbox">
      <h3 style={{ marginTop: 8 }}>Test-drive your AI assistant</h3>
      <p className="muted small">Send the assistant a real-looking request for this workflow. It decides what to do, shows whether a person must approve, cites your documents and drafts a reply you can copy.{demo ? " In this demo the answers are prebuilt from the sample documents, so nothing is sent to an AI model and it costs $0." : " Each test is one Amazon Bedrock call, counted against this workspace's daily limit."}</p>
      <div className="sample-row" role="group" aria-label="Sample requests">
        {samples.map((s) => (
          <button key={s.id} type="button" className={`sample${activeSample === s.id ? " active" : ""}`} disabled={busy} onClick={() => { setText(s.request); void run(s.request, demo ? s.id : undefined); }}>
            {s.label}
          </button>
        ))}
      </div>
      <form className="sandbox-form" onSubmit={(e) => { e.preventDefault(); void run(text); }}>
        <label htmlFor="sandbox-request" className="sr-only">Your request</label>
        <input id="sandbox-request" type="text" value={text} maxLength={1000} placeholder="Or type your own request" onChange={(e) => { setText(e.target.value); setActiveSample(null); }} />
        <button className="btn btn-primary" type="submit" disabled={busy}>{busy ? "Working…" : "Run test"}</button>
      </form>
      {error && <p className="alert" role="alert">{error}</p>}
      {result && (
        <div className="sandbox-result" aria-live="polite">
          <div className="sandbox-head">
            <div><div className="claim-kicker">Decision</div><div className="sandbox-decision">{result.decision}</div></div>
            <span className={`guard guard-${result.guardrail}`}>{GUARDRAIL_LABEL[result.guardrail]}</span>
          </div>
          <p className="small sandbox-reason"><b>Why:</b> {result.guardrailReason}</p>
          <div className="draft">
            <div className="row" style={{ justifyContent: "space-between" }}><div className="claim-kicker">Draft reply</div><CopyButton text={result.draftResponse} label="Copy reply" /></div>
            <p className="draft-text">{result.draftResponse}</p>
          </div>
          <div className="sandbox-cites">
            <div className="claim-kicker">Documents cited</div>
            {result.citations.length === 0 ? <p className="muted small">No document supports this request directly.</p> : result.citations.map((c) => {
              const e = result.evidence[c];
              return e ? (
                <details key={c} className="cite-card"><summary><span className="cite">{c}</span> {e.documentName}</summary><p className="small">{e.text}</p></details>
              ) : <span key={c} className="cite">{c}</span>;
            })}
          </div>
          <p className="muted small sandbox-meta">
            {result.source === "demo"
              ? "Demo: prebuilt answer from the fictional sample documents · 0 model calls · $0.00000"
              : <>Amazon Bedrock Nova Lite · {result.usage?.inputTokens ?? 0} in / {result.usage?.outputTokens ?? 0} out tokens · estimated {usd(result.estimatedCostUsd ?? 0)}{result.quota ? ` · ${result.quota.used}/${result.quota.limit} test-drives used in the last 24 hours` : ""}</>}
          </p>
        </div>
      )}
    </div>
  );
}
