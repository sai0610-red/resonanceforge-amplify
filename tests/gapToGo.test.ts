import { describe, expect, it } from "vitest";
import { QUESTIONS, QUESTION_BY_ID, decideVerdict, planGapToGo, MIN_DIMENSION_SUM, type Answers } from "../src/lib/rubric";
import { DEMO_ANSWERS } from "../src/lib/demo/redRiver";

const all = (v: number): Answers => Object.fromEntries(QUESTIONS.map((q) => [q.id, v]));
const apply = (a: Answers, moves: { questionId: string; to: number }[]) => ({ ...a, ...Object.fromEntries(moves.map((m) => [m.questionId, m.to])) });

/** Brute force over one dimension: the cheapest way to meet the same constraints. */
function bruteForceDimensionCost(a: Answers, dim: string, floors: Record<string, number>): number {
  const qs = QUESTIONS.filter((q) => q.dimension === dim);
  let best = Infinity;
  const rec = (i: number, cur: number[]) => {
    if (i === qs.length) {
      if (cur.reduce((x, y) => x + y, 0) >= MIN_DIMENSION_SUM) best = Math.min(best, qs.reduce((c, q, k) => c + (cur[k] - a[q.id]) * q.effortPerStep, 0));
      return;
    }
    const q = qs[i];
    for (let v = Math.max(a[q.id], floors[q.id] ?? 1); v <= 5; v++) rec(i + 1, [...cur, v]);
  };
  rec(0, []);
  return best;
}

describe("gap-to-go planner", () => {
  it("returns no moves when already ready", () => {
    const p = planGapToGo(all(4));
    expect(p.alreadyReady).toBe(true);
    expect(p.moves).toEqual([]);
  });

  it("turns the demo into Ready for pilot, and only ever raises answers", () => {
    const p = planGapToGo(DEMO_ANSWERS);
    expect(p.currentVerdict).toBe("Needs work");
    expect(p.projectedVerdict).toBe("Ready for pilot");
    expect(decideVerdict(apply(DEMO_ANSWERS, p.moves)).verdict).toBe("Ready for pilot");
    for (const m of p.moves) { expect(m.to).toBeGreaterThan(m.from); expect(m.to).toBeLessThanOrEqual(5); }
    expect(p.totalEffort).toBe(p.moves.reduce((a, m) => a + m.effort, 0));
  });

  it("clears hard stops", () => {
    const p = planGapToGo({ ...all(4), adopt_security_compliance: 1 });
    expect(p.moves.find((m) => m.questionId === "adopt_security_compliance")?.to).toBeGreaterThanOrEqual(3);
    expect(p.projectedVerdict).toBe("Ready for pilot");
  });

  it("matches a brute-force optimum on 200 random answer sets", () => {
    let seed = 42;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const floors = { access_data_quality: 3, adapt_exec_sponsorship: 3, adopt_security_compliance: 3, adopt_human_in_loop: 3, adopt_production_ownership: 3, access_pii_governance: 2 };
    for (let n = 0; n < 200; n++) {
      const a: Answers = Object.fromEntries(QUESTIONS.map((q) => [q.id, 1 + Math.floor(rnd() * 5)]));
      const p = planGapToGo(a);
      if (p.alreadyReady) continue;
      expect(p.projectedVerdict).toBe("Ready for pilot");
      const optimal = ["access", "adapt", "adopt"].reduce((c, d) => c + bruteForceDimensionCost(a, d, floors), 0);
      expect(p.totalEffort).toBe(optimal);
    }
  });

  it("explains forced moves", () => {
    const p = planGapToGo({ ...all(5), adapt_exec_sponsorship: 1 });
    const m = p.moves.find((x) => x.questionId === "adapt_exec_sponsorship")!;
    expect(m.why).toMatch(/Required/);
    expect(QUESTION_BY_ID.get(m.questionId)).toBeDefined();
  });
});
