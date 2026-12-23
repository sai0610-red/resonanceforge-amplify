"use client";
import type { Report } from "@/lib/agents/pipeline";
import { DIMENSION_LABEL, QUESTION_BY_ID, type GapToGoPlan } from "@/lib/rubric";
import { ScoreRing } from "./ScoreRing";

type Verdict = Report["verdict"];

const ANSWER: Record<Verdict, { answer: string; line: string; cls: string }> = {
  "Ready for pilot": { answer: "Yes", line: "This work looks ready for a small, time-boxed AI pilot.", cls: "dc-yes" },
  "Needs work": { answer: "Not yet", line: "Close, but a few things should be fixed before you fund an AI pilot.", cls: "dc-notyet" },
  "Not ready": { answer: "Not yet", line: "Something important is missing. Fix the basics below before spending on an AI pilot.", cls: "dc-notyet" },
};

export interface DecisionDelta { label: string; tone: "up" | "neutral" }

/** Top-of-report card in plain English, so an owner or VP gets the answer in about 10 seconds. */
export function DecisionCard({ verdict, ruleVerdict, gapToGo, reasons, score, deltas = [], actions, id }: {
  verdict: Verdict; ruleVerdict?: Verdict; gapToGo: GapToGoPlan; reasons: string[];
  score?: number; deltas?: DecisionDelta[]; actions?: React.ReactNode; id?: string;
}) {
  const a = ANSWER[verdict];
  const moves = gapToGo.moves.slice(0, 3);
  const lowered = ruleVerdict && ruleVerdict !== verdict;
  return (
    <div id={id} className={`card decision-card ${a.cls}`} aria-labelledby="dc-q">
      <div className="dc-main">
        <div className="dc-text">
          <div className="eyebrow" id="dc-q">Should we fund this AI project now?</div>
          <div className="dc-answer" key={a.answer + verdict}>{a.answer}</div>
          <p className="dc-line">{a.line} <span className="muted">(Verdict: {verdict})</span></p>
          {deltas.length > 0 && (
            <div className="delta-row" aria-live="polite">
              {deltas.map((d) => <span key={d.label} className={`delta ${d.tone === "up" ? "delta-up" : ""}`}>{d.label}</span>)}
            </div>
          )}
          {lowered && <p className="small">The scoring rules said &quot;{ruleVerdict}&quot;, and the review step lowered it to &quot;{verdict}&quot;. See &quot;What could go wrong&quot; below.</p>}
          {verdict === "Ready for pilot" ? (
            <p><b>Next step:</b> agree the 30-day pilot plan below with your sponsor, and keep a person checking the AI&apos;s work.</p>
          ) : moves.length > 0 ? (
            <>
              <b>Fix these first ({moves.length === gapToGo.moves.length ? "the full list" : `top ${moves.length} of ${gapToGo.moves.length}`}):</b>
              <ol className="dc-fixes">
                {moves.map((m) => {
                  const q = QUESTION_BY_ID.get(m.questionId);
                  return <li key={m.questionId}><b>{q?.shortLabel ?? m.label}</b> ({DIMENSION_LABEL[q?.dimension ?? "access"]}): {m.why}</li>;
                })}
              </ol>
            </>
          ) : (
            <ul className="dc-fixes">{reasons.slice(0, 3).map((r) => <li key={r}>{r}</li>)}</ul>
          )}
          {actions && <div className="row dc-actions no-print">{actions}</div>}
        </div>
        {typeof score === "number" && (
          <div className="dc-ring"><ScoreRing value={score} verdict={verdict} size={150} /></div>
        )}
      </div>
    </div>
  );
}
