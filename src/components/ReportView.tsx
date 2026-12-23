"use client";
import type { Report } from "@/lib/agents/pipeline";
import { DIMENSION_LABEL, QUESTION_BY_ID, describeMove } from "@/lib/rubric";
import { Cites, ScoreBar, VerdictBadge } from "./ui";
import { DecisionCard } from "./DecisionCard";
import { ExecutiveBrief, type BriefDecision } from "./ExecutiveBrief";
import { AgentTabs, Icon } from "./AgentTabs";
import { StickyDecisionBar, type JumpLink } from "./StickyDecisionBar";
import { Reveal } from "./Reveal";
import { AssistTabs } from "./AssistTabs";
import { SandboxPanel } from "./SandboxPanel";
import { FixKitPanel } from "./FixKitPanel";

const usd = (n: number) => (n < 0.01 ? `$${n.toFixed(5)}` : `$${n.toFixed(4)}`);

export interface AssistContext { assessmentId?: string; templateId?: string }

export function ReportView({ report, decisions = [], whatIfId, assist }: { report: Report; decisions?: BriefDecision[]; whatIfId?: string; assist?: AssistContext }) {
  const ev = report.evidence;
  const claims = report.diagnosis.claimChecks;
  const links: JumpLink[] = [
    { id: "decision", label: "Decision" },
    ...(claims.length ? [{ id: "claim-check", label: "Claim check" }] : []),
    { id: "agents", label: "Agent results" },
    { id: "action-plan", label: "Action plan" },
    ...(assist ? [{ id: "test-drive", label: "Test-drive" }, { id: "fix-kit", label: "Fix kit" }] : []),
    ...(whatIfId ? [{ id: whatIfId, label: "What-if" }] : []),
    { id: "audit", label: "Cost & audit" },
  ];

  return (
    <>
    <ExecutiveBrief b={{ organization: report.context.orgName, workflow: report.context.workflowName, verdict: report.verdict, ruleVerdict: report.ruleVerdict, scores: report.scores, verdictReasons: report.verdictReasons, gapToGo: report.gapToGo, pilotCharter: report.pilotCharter, risks: report.critique.risks, claimChecks: report.diagnosis.claimChecks, decisions }} />
    <StickyDecisionBar anchorId="decision" verdict={report.verdict} score={report.scores.mean} links={links} onPrint />
    <div className="grid screen-report report-grid">
      <DecisionCard id="decision" verdict={report.verdict} ruleVerdict={report.ruleVerdict} gapToGo={report.gapToGo} reasons={report.verdictReasons} score={report.scores.mean} />

      <Reveal className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <div><div className="eyebrow" style={{ color: "var(--navy-700)" }}>Leadership brief</div><h2 style={{ margin: "4px 0" }}>{report.context.workflowName}</h2><div className="muted small">{report.context.orgName}</div></div>
          <VerdictBadge verdict={report.verdict} />
        </div>
        <div className="grid grid-3 dim-bars" style={{ marginTop: 16 }}>
          <ScoreBar label={DIMENSION_LABEL.access} value={report.scores.access} tone={report.scores.access >= 6 ? "ok" : "warn"} />
          <ScoreBar label={DIMENSION_LABEL.adapt} value={report.scores.adapt} tone={report.scores.adapt >= 6 ? "ok" : "warn"} />
          <ScoreBar label={DIMENSION_LABEL.adopt} value={report.scores.adopt} tone={report.scores.adopt >= 6 ? "ok" : "warn"} />
        </div>
        <ul className="reasons">{report.verdictReasons.map((r) => <li key={r}>{r}</li>)}</ul>
      </Reveal>

      {claims.length > 0 && (
        <Reveal className="card claim-card" >
          <div id="claim-check" className="anchor" />
          <div className="row" style={{ justifyContent: "space-between" }}>
            <h3 style={{ margin: 0 }}>Claim check: your documents disagree with {claims.length === 1 ? "an answer" : `${claims.length} answers`}</h3>
            <span className="pill pill-warn">{claims.length} to review</span>
          </div>
          <p className="muted small">Each card compares what the team answered with what its own document says.</p>
          <div className="claim-list">
            {claims.map((c) => {
              const q = QUESTION_BY_ID.get(c.questionId);
              return (
                <div className="claim" key={c.questionId}>
                  <div className="claim-title"><b>{q?.shortLabel ?? c.questionId}</b>{q && <span className="muted small"> · {DIMENSION_LABEL[q.dimension]}</span>}</div>
                  <div className="claim-compare">
                    <div className="claim-side claim-answered">
                      <div className="claim-kicker">What your team answered</div>
                      <div className="claim-score">{c.claimedAnswer}<span>/5</span></div>
                      <div className="small">{q?.options[c.claimedAnswer - 1]}</div>
                    </div>
                    <div className="claim-vs" aria-hidden>vs</div>
                    <div className="claim-side claim-doc">
                      <div className="claim-kicker">What your document says <Cites ids={c.citations} evidence={ev.diagnostician} /></div>
                      <div className="claim-score">{c.evidenceSuggests}<span>/5</span></div>
                      <div className="small">{q?.options[c.evidenceSuggests - 1]}</div>
                    </div>
                  </div>
                  <p className="claim-why small">{c.explanation}</p>
                </div>
              );
            })}
          </div>
        </Reveal>
      )}

      <Reveal className="card" >
        <div id="action-plan" className="anchor" />
        <h3>Cheapest path to a go</h3>
        {report.gapToGo.alreadyReady ? <p>Ready for a pilot now.</p> : (
          <>
            <p className="muted small">{report.gapToGo.moves.length} changes, effort score {report.gapToGo.totalEffort} (1 = days of work per step, 5 = quarters). Projected verdict after these fixes: <b>{report.gapToGo.projectedVerdict}</b>.</p>
            <ol className="plan-list">
              {report.gapToGo.moves.map((m) => (
                <li className="move" key={m.questionId}><span>{describeMove(m)}<br /><span className="muted small">{m.why}</span></span><span className="pill">effort {m.effort}</span></li>
              ))}
            </ol>
          </>
        )}
      </Reveal>

      <Reveal>
        <div id="agents" className="anchor" />
        <AgentTabs tabs={[
          { id: "why", label: "Why this score", agent: "Diagnostician", icon: <Icon name="search" />, content: (
            <div className="grid grid-3">
              {(["access", "adapt", "adopt"] as const).map((d) => (
                <div className="agent-block" key={d}>
                  <div className="agent-block-head"><b>{DIMENSION_LABEL[d]}</b><span className="num">{report.scores[d]}/10</span></div>
                  <p className="small">{report.diagnosis.dimensions[d].narrative}<Cites ids={report.diagnosis.dimensions[d].citations} evidence={ev.diagnostician} /></p>
                </div>
              ))}
            </div>
          ) },
          { id: "design", label: "System blueprint", agent: "Architect", icon: <Icon name="blueprint" />, content: (
            <>
              <p>{report.architecture.summary}<Cites ids={report.architecture.citations} evidence={ev.architect} /></p>
              <div className="table-wrap"><table><thead><tr><th>Agent</th><th>Does</th><th>Calls</th><th>Human approves</th></tr></thead>
                <tbody>{report.architecture.agents.map((a) => <tr key={a.name}><td><b>{a.name}</b></td><td>{a.responsibility}</td><td>{a.tools.join(", ")}</td><td>{a.humanApproval ? "Yes" : "No"}</td></tr>)}</tbody></table></div>
              <p className="small"><b>Guardrails:</b> {report.architecture.guardrails.join(" · ")}</p>
            </>
          ) },
          { id: "plan", label: "30-day pilot plan", agent: "Pilot Planner", icon: <Icon name="calendar" />, content: (
            <>
              <p>{report.pilotCharter.objective}</p>
              <div className="table-wrap"><table><thead><tr><th>Metric</th><th>How measured</th><th>Target</th></tr></thead>
                <tbody>{report.pilotCharter.successMetrics.map((m) => <tr key={m.metric}><td>{m.metric}</td><td>{m.howMeasured}</td><td>{m.target}</td></tr>)}</tbody></table></div>
              <ol className="weeks small">{report.pilotCharter.weeks.map((w) => <li key={w.week}><b>Week {w.week}:</b> {w.focus}</li>)}</ol>
              <p className="small"><b>Stop early if:</b> {report.pilotCharter.killCriteria.join("; ")}</p>
            </>
          ) },
          { id: "risks", label: "Risks & guardrails", agent: "Critic", icon: <Icon name="shield" />, content: (
            <div className="risk-list">
              {report.critique.risks.map((r) => (
                <div className="risk" key={r.risk}>
                  <span className={`pill sev-${r.severity}`}>{r.severity}</span>
                  <div><div>{r.risk}<Cites ids={r.citations} evidence={ev.critic} /></div><div className="muted small">Mitigation: {r.mitigation}</div></div>
                </div>
              ))}
            </div>
          ) },
        ]} />
      </Reveal>

      {assist && (
        <Reveal>
          <div id="test-drive" className="anchor" /><div id="fix-kit" className="anchor" />
          <AssistTabs tabs={[
            { id: "sandbox", label: "Test-drive your AI assistant", hint: "Send a request, see the decision, guardrail and draft reply", content: <SandboxPanel assessmentId={assist.assessmentId} templateId={assist.templateId} workflowName={report.context.workflowName} /> },
            { id: "fixkit", label: "Instant Fix Kit", hint: "We wrote the missing docs for you", content: <FixKitPanel assessmentId={assist.assessmentId} templateId={assist.templateId} /> },
          ]} />
        </Reveal>
      )}

      <details className="card audit" id="audit">
        <summary><h3 style={{ display: "inline" }}>How it ran: cost &amp; audit ledger</h3></summary>
        <p className="muted small">Technical details for reviewers: each AI agent call, its model, tokens, time and estimated model cost. Unsupported citations are removed before you see the report.</p>
        <div className="table-wrap"><table><thead><tr><th>Agent</th><th>Model</th><th>Tokens in / out</th><th>Time</th><th>Est. cost</th><th>Citations removed</th></tr></thead>
          <tbody>
            {report.ledger.map((l) => <tr key={l.agent}><td>{l.agent}</td><td>{l.modelId}</td><td>{l.usage.inputTokens} / {l.usage.outputTokens}</td><td>{(l.latencyMs / 1000).toFixed(1)} s</td><td>{usd(l.costUsd)}</td><td>{l.citationsDropped}</td></tr>)}
            <tr><td><b>Total</b></td><td /><td><b>{report.totals.inputTokens} / {report.totals.outputTokens}</b></td><td><b>{(report.totals.latencyMs / 1000).toFixed(1)} s</b></td><td><b>{usd(report.totals.costUsd)}</b></td><td><b>{report.totals.citationsDropped}</b></td></tr>
          </tbody></table></div>
      </details>
    </div>
    </>
  );
}
