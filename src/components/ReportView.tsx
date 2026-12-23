"use client";
import type { Report } from "@/lib/agents/pipeline";
import { DIMENSION_LABEL, QUESTION_BY_ID, describeMove } from "@/lib/rubric";
import { Cites, ScoreBar, VerdictBadge } from "./ui";
import { DecisionCard } from "./DecisionCard";
import { ExecutiveBrief, type BriefDecision } from "./ExecutiveBrief";

const usd = (n: number) => (n < 0.01 ? `$${n.toFixed(5)}` : `$${n.toFixed(4)}`);

export function ReportView({ report, decisions = [] }: { report: Report; decisions?: BriefDecision[] }) {
  const ev = report.evidence;
  return (
    <>
    <ExecutiveBrief b={{ organization: report.context.orgName, workflow: report.context.workflowName, verdict: report.verdict, ruleVerdict: report.ruleVerdict, scores: report.scores, verdictReasons: report.verdictReasons, gapToGo: report.gapToGo, pilotCharter: report.pilotCharter, risks: report.critique.risks, claimChecks: report.diagnosis.claimChecks, decisions }} />
    <div className="grid screen-report">
      <DecisionCard verdict={report.verdict} ruleVerdict={report.ruleVerdict} gapToGo={report.gapToGo} reasons={report.verdictReasons} />
      <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div><div className="eyebrow" style={{ color: "var(--navy-700)" }}>Leadership brief</div><h2 style={{ margin: "4px 0" }}>{report.context.workflowName}</h2><div className="muted small">{report.context.orgName}</div></div>
          <VerdictBadge verdict={report.verdict} />
        </div>
        <div className="grid grid-3" style={{ marginTop: 16 }}>
          <ScoreBar label={DIMENSION_LABEL.access} value={report.scores.access} />
          <ScoreBar label={DIMENSION_LABEL.adapt} value={report.scores.adapt} />
          <ScoreBar label={DIMENSION_LABEL.adopt} value={report.scores.adopt} />
        </div>
        <ul>{report.verdictReasons.map((r) => <li key={r}>{r}</li>)}</ul>
      </div>

      {report.diagnosis.claimChecks.length > 0 && (
        <div className="card" style={{ borderColor: "#fcd34d" }}>
          <h3>Claim check: your documents disagree with an answer</h3>
          {report.diagnosis.claimChecks.map((c) => (
            <p key={c.questionId}><b>{QUESTION_BY_ID.get(c.questionId)?.shortLabel}</b>: answered {c.claimedAnswer}/5, documents suggest {c.evidenceSuggests}/5. {c.explanation}<Cites ids={c.citations} evidence={ev.diagnostician} /></p>
          ))}
        </div>
      )}

      <div className="grid grid-2">
        <div className="card">
          <h3>Why these scores</h3>
          {(["access", "adapt", "adopt"] as const).map((d) => (
            <p key={d}><b>{d.toUpperCase()}.</b> {report.diagnosis.dimensions[d].narrative}<Cites ids={report.diagnosis.dimensions[d].citations} evidence={ev.diagnostician} /></p>
          ))}
        </div>
        <div className="card">
          <h3>Cheapest path to a go</h3>
          {report.gapToGo.alreadyReady ? <p>Ready for a pilot now.</p> : report.gapToGo.moves.map((m) => (
            <div className="move" key={m.questionId}><span>{describeMove(m)}<br /><span className="muted small">{m.why}</span></span><span className="pill">effort {m.effort}</span></div>
          ))}
        </div>
      </div>

      <div className="card">
        <h3>Agent design</h3>
        <p>{report.architecture.summary}<Cites ids={report.architecture.citations} evidence={ev.architect} /></p>
        <table><thead><tr><th>Agent</th><th>Does</th><th>Calls</th><th>Human approves</th></tr></thead>
          <tbody>{report.architecture.agents.map((a) => <tr key={a.name}><td><b>{a.name}</b></td><td>{a.responsibility}</td><td>{a.tools.join(", ")}</td><td>{a.humanApproval ? "Yes" : "No"}</td></tr>)}</tbody></table>
        <p className="small"><b>Guardrails:</b> {report.architecture.guardrails.join(" · ")}</p>
      </div>

      <div className="grid grid-2">
        <div className="card">
          <h3>30-day pilot charter</h3>
          <p>{report.pilotCharter.objective}</p>
          <table><thead><tr><th>Metric</th><th>How measured</th><th>Target</th></tr></thead>
            <tbody>{report.pilotCharter.successMetrics.map((m) => <tr key={m.metric}><td>{m.metric}</td><td>{m.howMeasured}</td><td>{m.target}</td></tr>)}</tbody></table>
          <ol className="small">{report.pilotCharter.weeks.map((w) => <li key={w.week}>Week {w.week}: {w.focus}</li>)}</ol>
          <p className="small"><b>Stop early if:</b> {report.pilotCharter.killCriteria.join("; ")}</p>
        </div>
        <div className="card">
          <h3>What could go wrong</h3>
          {report.critique.risks.map((r) => (
            <p key={r.risk}><span className={`pill`} style={{ background: r.severity === "high" ? "#ffedd5" : r.severity === "medium" ? "#fef3c7" : "#e2e8f0", color: "#7c2d12" }}>{r.severity}</span> {r.risk}<Cites ids={r.citations} evidence={ev.critic} /><br /><span className="muted small">Mitigation: {r.mitigation}</span></p>
          ))}
        </div>
      </div>

      <details className="card audit">
        <summary><h3 style={{ display: "inline" }}>How it ran: cost &amp; audit ledger</h3></summary>
        <p className="muted small">Technical details for reviewers: each AI agent call, its model, tokens, time and estimated model cost.</p>
        <p className="muted small">Every agent call, its tokens, time and estimated model cost. Unsupported citations are removed before you see the report.</p>
        <table><thead><tr><th>Agent</th><th>Model</th><th>Tokens in / out</th><th>Time</th><th>Est. cost</th><th>Citations removed</th></tr></thead>
          <tbody>
            {report.ledger.map((l) => <tr key={l.agent}><td>{l.agent}</td><td>{l.modelId}</td><td>{l.usage.inputTokens} / {l.usage.outputTokens}</td><td>{(l.latencyMs / 1000).toFixed(1)} s</td><td>{usd(l.costUsd)}</td><td>{l.citationsDropped}</td></tr>)}
            <tr><td><b>Total</b></td><td /><td><b>{report.totals.inputTokens} / {report.totals.outputTokens}</b></td><td><b>{(report.totals.latencyMs / 1000).toFixed(1)} s</b></td><td><b>{usd(report.totals.costUsd)}</b></td><td><b>{report.totals.citationsDropped}</b></td></tr>
          </tbody></table>
      </details>
    </div>
    </>
  );
}
