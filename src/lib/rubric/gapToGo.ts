import { DIMENSIONS, QUESTIONS, QUESTION_BY_ID, type Answers } from "./questions";
import { HARD_STOPS, PILOT_GATES, PILOT_GATE_MIN, READY_DIMENSION_MIN, decideVerdict, type Verdict } from "./verdict";

export interface Move { questionId: string; label: string; from: number; to: number; effort: number; why: string }
export interface GapToGoPlan { currentVerdict: Verdict; alreadyReady: boolean; moves: Move[]; totalEffort: number; projectedVerdict: Verdict }

/** Smallest answer sum per dimension that rounds to READY_DIMENSION_MIN: round((sum/5)*2) >= 6 -> sum >= 14. */
export const MIN_DIMENSION_SUM = Math.ceil(((READY_DIMENSION_MIN - 0.5) / 2) * 5);

/**
 * The cheapest set of answer upgrades that turns the verdict into "Ready for pilot".
 *
 * Cost model: raising question q by one step costs q.effortPerStep. The constraints split by
 * dimension (each needs a sum of at least MIN_DIMENSION_SUM, with per-question floors from the
 * pilot gates and hard stops), and every step on a question costs the same, so for each
 * dimension: lift every question to its floor (forced), then buy the remaining points from the
 * cheapest questions first. That greedy choice is optimal for this cost model.
 */
export function planGapToGo(answers: Answers): GapToGoPlan {
  const current = decideVerdict(answers).verdict;
  if (current === "Ready for pilot") return { currentVerdict: current, alreadyReady: true, moves: [], totalEffort: 0, projectedVerdict: current };

  const target: Answers = { ...answers };
  const floorReason = new Map<string, string>();
  for (const id of PILOT_GATES) if (target[id] < PILOT_GATE_MIN) { target[id] = PILOT_GATE_MIN; floorReason.set(id, "pilot gate"); }
  for (const [id, stop] of Object.entries(HARD_STOPS)) if (target[id] <= stop) { target[id] = stop + 1; floorReason.set(id, "hard stop"); }

  for (const d of DIMENSIONS) {
    const qs = QUESTIONS.filter((q) => q.dimension === d);
    let sum = qs.reduce((a, q) => a + target[q.id], 0);
    const byCost = [...qs].sort((a, b) => a.effortPerStep - b.effortPerStep || a.id.localeCompare(b.id));
    while (sum < MIN_DIMENSION_SUM) {
      const q = byCost.find((x) => target[x.id] < 5);
      if (!q) break;
      target[q.id] += 1;
      sum += 1;
    }
  }

  const moves: Move[] = QUESTIONS.filter((q) => target[q.id] !== answers[q.id]).map((q) => ({
    questionId: q.id,
    label: q.shortLabel,
    from: answers[q.id],
    to: target[q.id],
    effort: (target[q.id] - answers[q.id]) * q.effortPerStep,
    why: floorReason.has(q.id) ? `Required: ${floorReason.get(q.id)}` : `Cheapest way to lift ${q.dimension.toUpperCase()} to ${READY_DIMENSION_MIN}/10`,
  }));
  moves.sort((a, b) => a.effort - b.effort || a.questionId.localeCompare(b.questionId));
  return {
    currentVerdict: current,
    alreadyReady: false,
    moves,
    totalEffort: moves.reduce((a, m) => a + m.effort, 0),
    projectedVerdict: decideVerdict(target).verdict,
  };
}

export function describeMove(m: Move): string {
  const q = QUESTION_BY_ID.get(m.questionId);
  return `${m.label}: from "${q?.options[m.from - 1]}" to "${q?.options[m.to - 1]}"`;
}
