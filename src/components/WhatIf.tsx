"use client";
import { useMemo, useState } from "react";
import { DIMENSION_LABEL, DIMENSIONS, QUESTIONS, decideVerdict, describeMove, planGapToGo, type Answers } from "@/lib/rubric";
import { ScoreBar, VerdictBadge } from "./ui";
import { ScoreRing } from "./ScoreRing";
import { DecisionCard, type DecisionDelta } from "./DecisionCard";

const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(Math.round(n * 10) / 10).toFixed(1)}`;

/**
 * Readiness what-if: move any answer and watch the scores, the verdict gate and the cheapest
 * path to "Ready for pilot" recompute instantly in the browser. Pure rubric code, no model call.
 */
export function WhatIf({ initial, id }: { initial: Answers; id?: string }) {
  const [answers, setAnswers] = useState<Answers>(initial);
  const result = useMemo(() => decideVerdict(answers), [answers]);
  const plan = useMemo(() => planGapToGo(answers), [answers]);
  const base = useMemo(() => decideVerdict(initial), [initial]);
  const basePlan = useMemo(() => planGapToGo(initial), [initial]);
  const changed = QUESTIONS.filter((q) => answers[q.id] !== initial[q.id]).length;

  const deltas: DecisionDelta[] = [];
  if (changed > 0) {
    const dm = result.scores.mean - base.scores.mean;
    deltas.push({ label: `${signed(dm)} overall vs baseline`, tone: dm > 0 ? "up" : "neutral" });
    for (const d of DIMENSIONS) {
      const dd = result.scores[d] - base.scores[d];
      if (dd !== 0) deltas.push({ label: `${signed(dd)} ${DIMENSION_LABEL[d].split(" (")[0]}`, tone: dd > 0 ? "up" : "neutral" });
    }
    const cleared = basePlan.moves.filter((m) => answers[m.questionId] >= m.to).length;
    if (cleared > 0) deltas.push({ label: `${cleared} of ${basePlan.moves.length} fixes made`, tone: "up" });
    if (result.verdict !== base.verdict) deltas.push({ label: `Verdict: ${base.verdict} → ${result.verdict}`, tone: result.verdict === "Ready for pilot" ? "up" : "neutral" });
  }

  function applyCheapest() {
    const next = { ...answers };
    for (const m of plan.moves) next[m.questionId] = m.to;
    setAnswers(next);
  }

  return (
    <div id={id} className="whatif">
      <DecisionCard
        verdict={result.verdict}
        gapToGo={plan}
        reasons={result.reasons}
        score={result.scores.mean}
        deltas={deltas}
        actions={
          <>
            {!plan.alreadyReady && plan.moves.length > 0 && (
              <button type="button" className="btn btn-primary" onClick={applyCheapest}>Apply cheapest fixes ({plan.moves.length})</button>
            )}
            <button type="button" className="btn btn-ghost" onClick={() => setAnswers(initial)} disabled={!changed}>Reset to baseline</button>
            <span className="muted small" aria-live="polite">{changed ? `${changed} answer${changed === 1 ? "" : "s"} changed from baseline` : "Showing the baseline answers"}</span>
          </>
        }
      />
      <div className="grid grid-2" style={{ marginTop: 16 }}>
        <div className="card">
          <h3>What if…</h3>
          <p className="muted small">Drag a slider to change an answer. Scores and the verdict update instantly. No AI is called.</p>
          {QUESTIONS.map((q) => {
            const diff = answers[q.id] !== initial[q.id];
            return (
              <div key={q.id} className={`field slider-field ${diff ? "is-changed" : ""}`}>
                <label htmlFor={`wi-${q.id}`}>{q.shortLabel} <span className="muted small">· {DIMENSION_LABEL[q.dimension]} · </span><span className="num">{answers[q.id]}/5</span>{diff && <span className="changed-tag">was {initial[q.id]}</span>}</label>
                <input id={`wi-${q.id}`} className="slider" type="range" min={1} max={5} step={1} value={answers[q.id]}
                  style={{ "--fill": `${((answers[q.id] - 1) / 4) * 100}%` } as React.CSSProperties}
                  onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: Number(e.target.value) }))} aria-valuetext={q.options[answers[q.id] - 1]} />
                <div className="muted small">{q.options[answers[q.id] - 1]}</div>
              </div>
            );
          })}
        </div>
        <div className="grid" style={{ alignContent: "start" }}>
          <div className="card live-card">
            <div className="row" style={{ justifyContent: "space-between" }}><h3 style={{ margin: 0 }}>Live verdict</h3><VerdictBadge verdict={result.verdict} /></div>
            <div className="live-body">
              <ScoreRing value={result.scores.mean} verdict={result.verdict} size={120} />
              <div className="grid" style={{ flex: 1, minWidth: 200 }}>
                {DIMENSIONS.map((d) => <ScoreBar key={d} label={DIMENSION_LABEL[d]} value={result.scores[d]} tone={result.scores[d] >= 6 ? "ok" : "warn"} />)}
              </div>
            </div>
            <ul className="small reasons">{result.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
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
                <button type="button" className="btn btn-dark small" style={{ marginTop: 12 }} onClick={applyCheapest}>Apply these fixes</button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
