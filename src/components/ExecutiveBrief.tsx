"use client";
import type { Report } from "@/lib/agents/pipeline";
import { DIMENSION_LABEL, QUESTION_BY_ID, describeMove } from "@/lib/rubric";

export interface BriefDecision { decision: string; reviewer: string; note?: string; at: string }

export interface BriefData {
  organization: string;
  workflow: string;
  verdict: Report["verdict"];
  ruleVerdict?: Report["verdict"];
  scores: Report["scores"];
  verdictReasons: string[];
  gapToGo: Report["gapToGo"];
  pilotCharter?: Report["pilotCharter"];
  risks?: Report["critique"]["risks"];
  claimChecks?: Report["diagnosis"]["claimChecks"];
  decisions: BriefDecision[];
}

const ANSWER: Record<Report["verdict"], string> = { "Ready for pilot": "Yes", "Needs work": "Not yet", "Not ready": "Not yet" };
const decisionText = (d: string) => (d === "approve" ? "Approved" : "Changes requested");

/** Print-only executive one-pager. Hidden on screen; shown by the @media print stylesheet. */
export function ExecutiveBrief({ b }: { b: BriefData }) {
  const latest = b.decisions[0];
  return (
    <article className="exec-brief" aria-hidden="true">
      <header className="xb-head">
        <div><span className="xb-mark" /> <b>ResonanceForge</b> · Executive brief</div>
        <div>{new Date().toLocaleDateString("en-US", { year: "numeric", month: "long", day: "numeric" })}</div>
      </header>
      <div className="xb-org">{b.organization}</div>
      <h1>{b.workflow}</h1>

      <section className="xb-decision">
        <div>
          <div className="xb-label">Should we fund this AI project now?</div>
          <div className="xb-answer">{ANSWER[b.verdict]}</div>
        </div>
        <div>
          <div className="xb-label">Verdict</div>
          <div className="xb-verdict">{b.verdict}</div>
          {b.ruleVerdict && b.ruleVerdict !== b.verdict && <div className="xb-small">Scoring rules said &quot;{b.ruleVerdict}&quot;; the review step lowered it.</div>}
        </div>
        <div>
          <div className="xb-label">Sign-off status</div>
          <div className="xb-verdict">{latest ? `${decisionText(latest.decision)} by ${latest.reviewer}` : "Awaiting sponsor decision"}</div>
          {latest && <div className="xb-small">{new Date(latest.at).toLocaleString("en-US")}{latest.note ? ` · ${latest.note}` : ""}</div>}
        </div>
      </section>

      <section className="xb-scores">
        {(["access", "adapt", "adopt"] as const).map((d) => (
          <div key={d} className="xb-score"><span>{DIMENSION_LABEL[d]}</span><b>{b.scores[d]}/10</b><div className="xb-bar"><span style={{ width: `${b.scores[d] * 10}%` }} /></div></div>
        ))}
      </section>

      <section>
        <h2>Why</h2>
        <ul>{b.verdictReasons.map((r) => <li key={r}>{r}</li>)}</ul>
      </section>

      {b.claimChecks && b.claimChecks.length > 0 && (
        <section>
          <h2>Claim check: the documents disagree with an answer</h2>
          <ul>{b.claimChecks.map((c) => <li key={c.questionId}><b>{QUESTION_BY_ID.get(c.questionId)?.shortLabel}</b>: answered {c.claimedAnswer}/5, documents suggest {c.evidenceSuggests}/5. {c.explanation}</li>)}</ul>
        </section>
      )}

      <section className="xb-two">
        <div>
          <h2>Cheapest path to a go</h2>
          {b.gapToGo.alreadyReady ? <p>Ready for a pilot now.</p> : <ol>{b.gapToGo.moves.map((m) => <li key={m.questionId}>{describeMove(m)} <span className="xb-small">(effort {m.effort})</span></li>)}</ol>}
        </div>
        <div>
          <h2>Top risks</h2>
          <ul>{(b.risks ?? []).slice(0, 3).map((r) => <li key={r.risk}><b>{r.severity}.</b> {r.risk}</li>)}</ul>
        </div>
      </section>

      {b.pilotCharter && (
        <section>
          <h2>30-day pilot plan</h2>
          <p>{b.pilotCharter.objective}</p>
          <ol>{b.pilotCharter.weeks.map((w) => <li key={w.week}>Week {w.week}: {w.focus}</li>)}</ol>
          <p className="xb-small"><b>Stop early if:</b> {b.pilotCharter.killCriteria.join("; ")}</p>
        </section>
      )}

      {b.decisions.length > 1 && (
        <section>
          <h2>Earlier decisions</h2>
          <ul>{b.decisions.slice(1).map((d) => <li key={d.at}>{decisionText(d.decision)} by {d.reviewer} · {new Date(d.at).toLocaleString("en-US")}</li>)}</ul>
        </section>
      )}

      <footer className="xb-foot">Scores come from a fixed 15-question rubric in code; AI writes the explanation, never the score. ACCESS, ADAPT and ADOPT are the three readiness dimensions. Built on AWS Amplify Gen 3 and Amazon Bedrock.</footer>
    </article>
  );
}

export function PrintButton({ label = "Print / save executive brief (PDF)" }: { label?: string }) {
  return <button type="button" className="btn btn-ghost no-print" onClick={() => window.print()}>{label}</button>;
}
