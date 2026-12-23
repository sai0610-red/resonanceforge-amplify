"use client";
import { useEffect, useMemo, useState } from "react";
import { DIMENSION_LABEL, decideVerdict, planGapToGo } from "@/lib/rubric";
import { DEMO_TEMPLATES } from "@/lib/demo/templates";
import { ScoreRing } from "./ScoreRing";
import { ScoreBar, VerdictBadge } from "./ui";

/**
 * Hero preview card. Uses the fictional manufacturing demo answers and the real rubric code,
 * so the numbers shown are exactly what the demo produces. It plays once: baseline, then the
 * cheapest fixes applied. Visitors can replay or toggle it.
 */
export function HeroPreview() {
  const t = DEMO_TEMPLATES[0];
  const base = t.answers;
  const fixed = useMemo(() => {
    const a = { ...base };
    for (const m of planGapToGo(base).moves) a[m.questionId] = m.to;
    return a;
  }, [base]);
  const moves = planGapToGo(base).moves.length;
  const [applied, setApplied] = useState(false);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setTimeout(() => setApplied(true), 2600);
    return () => clearTimeout(id);
  }, []);

  const r = decideVerdict(applied ? fixed : base);
  const yes = r.verdict === "Ready for pilot";
  return (
    <div className={`hero-card ${yes ? "hero-card-yes" : ""}`} aria-live="polite">
      <div className="hero-card-top">
        <span className="hero-card-kicker">Sample report · fictional manufacturer</span>
        <VerdictBadge verdict={r.verdict} />
      </div>
      <div className="hero-card-body">
        <ScoreRing value={r.scores.mean} verdict={r.verdict} size={132} dark />
        <div className="hero-card-decision">
          <div className="hero-card-q">Should we fund this AI project now?</div>
          <div className={`hero-card-answer ${yes ? "is-yes" : "is-notyet"}`}>{yes ? "Yes" : "Not yet"}</div>
          <div className="hero-card-sub">{applied ? `After the ${moves} cheapest fixes` : "Based on today's answers"}</div>
        </div>
      </div>
      <div className="hero-card-bars">
        <ScoreBar label={DIMENSION_LABEL.access} value={r.scores.access} />
        <ScoreBar label={DIMENSION_LABEL.adapt} value={r.scores.adapt} />
        <ScoreBar label={DIMENSION_LABEL.adopt} value={r.scores.adopt} />
      </div>
      <button type="button" className="hero-card-toggle" onClick={() => setApplied((a) => !a)}>
        {applied ? "Show today's answers" : "Apply the cheapest fixes"}
      </button>
    </div>
  );
}
