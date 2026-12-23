"use client";
import { useMemo, useState } from "react";
import { DIMENSION_LABEL, QUESTIONS, decideVerdict, describeMove, planGapToGo, type Answers } from "@/lib/rubric";
import { ScoreBar, VerdictBadge } from "./ui";

/**
 * Readiness what-if: move any answer and watch the scores, the verdict gate and the cheapest
 * path to "Ready for pilot" recompute instantly in the browser. Pure rubric code, no model call.
 */
export function WhatIf({ initial }: { initial: Answers }) {
  const [answers, setAnswers] = useState<Answers>(initial);
  const result = useMemo(() => decideVerdict(answers), [answers]);
  const plan = useMemo(() => planGapToGo(answers), [answers]);
  const changed = QUESTIONS.filter((q) => answers[q.id] !== initial[q.id]).length;

  return (
    <div className="grid grid-2">
      <div className="card">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <h3>What if…</h3>
          <button type="button" className="btn btn-ghost small" onClick={() => setAnswers(initial)} disabled={!changed}>Reset ({changed} changed)</button>
        </div>
        {QUESTIONS.map((q) => (
          <div key={q.id} className="field">
            <label htmlFor={`wi-${q.id}`}>{q.shortLabel} <span className="muted small">· {DIMENSION_LABEL[q.dimension]} · {answers[q.id]}/5</span></label>
            <input id={`wi-${q.id}`} className="slider" type="range" min={1} max={5} step={1} value={answers[q.id]}
              onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: Number(e.target.value) }))} aria-valuetext={q.options[answers[q.id] - 1]} />
            <div className="muted small">{q.options[answers[q.id] - 1]}</div>
          </div>
        ))}
      </div>
      <div className="grid" style={{ alignContent: "start" }}>
        <div className="card">
          <div className="row" style={{ justifyContent: "space-between" }}><h3>Live verdict</h3><VerdictBadge verdict={result.verdict} /></div>
          <div className="grid" style={{ marginTop: 12 }}>
            <ScoreBar label={DIMENSION_LABEL.access} value={result.scores.access} />
            <ScoreBar label={DIMENSION_LABEL.adapt} value={result.scores.adapt} />
            <ScoreBar label={DIMENSION_LABEL.adopt} value={result.scores.adopt} />
          </div>
          <ul className="small">{result.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
        </div>
        <div className="card">
          <h3>Cheapest path to a go</h3>
          {plan.alreadyReady ? <p className="muted">Already ready for a pilot.</p> : (
            <>
              <p className="muted small">{plan.moves.length} changes, effort score {plan.totalEffort} (1 = days of work per step, 5 = quarters).</p>
              {plan.moves.map((m) => (
                <div key={m.questionId} className="move">
                  <span>{describeMove(m)}<br /><span className="muted small">{m.why}</span></span>
                  <span className="pill">effort {m.effort}</span>
                </div>
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
