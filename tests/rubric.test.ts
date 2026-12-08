import { describe, expect, it } from "vitest";
import { QUESTIONS, validateAnswers, score, dimensionScore, band, topGaps, decideVerdict, applyCriticDowngrade, type Answers } from "../src/lib/rubric";
import { DEMO_ANSWERS } from "../src/lib/demo/redRiver";

const all = (v: number): Answers => Object.fromEntries(QUESTIONS.map((q) => [q.id, v]));

describe("rubric", () => {
  it("has 15 questions, 5 per dimension, unique ids, 5 options each", () => {
    expect(QUESTIONS).toHaveLength(15);
    for (const d of ["access", "adapt", "adopt"]) expect(QUESTIONS.filter((q) => q.dimension === d)).toHaveLength(5);
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(15);
    for (const q of QUESTIONS) expect(q.options).toHaveLength(5);
  });

  it("validates missing and out-of-range answers", () => {
    const r = validateAnswers({ ...all(3), access_data_quality: 6, adopt_evals: 1, adapt_pilot_budget: undefined });
    expect(r.ok).toBe(false);
    if (!r.ok) { expect(r.invalid).toContain("access_data_quality"); expect(r.missing).toContain("adapt_pilot_budget"); }
    expect(validateAnswers(null).ok).toBe(false);
    expect(validateAnswers({ ...all(3), adopt_observability: 2.5 }).ok).toBe(false);
  });

  it("maps averages to 1-10 dimension scores and bands", () => {
    expect(dimensionScore([1, 1, 1, 1, 1])).toBe(2);
    expect(dimensionScore([5, 5, 5, 5, 5])).toBe(10);
    expect(dimensionScore([3, 3, 3, 3, 2])).toBe(6); // 14/5*2 = 5.6
    expect(dimensionScore([3, 3, 3, 2, 2])).toBe(5); // 13/5*2 = 5.2
    expect(band(4.4)).toBe("Low"); expect(band(4.5)).toBe("Medium"); expect(band(7.5)).toBe("High");
  });

  it("scores the fictional Red River demo as ACCESS 5, ADAPT 6, ADOPT 4, Medium", () => {
    expect(score(DEMO_ANSWERS)).toEqual({ access: 5, adapt: 6, adopt: 4, mean: 5, band: "Medium" });
  });

  it("picks gaps deterministically", () => {
    const gaps = topGaps(DEMO_ANSWERS);
    expect(gaps.length).toBe(5);
    expect(gaps.every((g) => g.answer <= 2)).toBe(true);
    expect(topGaps(all(5))).toHaveLength(3);
  });
});

describe("verdict gate", () => {
  it("Ready needs every dimension at 6+ and every pilot gate at 3+", () => {
    expect(decideVerdict(all(5)).verdict).toBe("Ready for pilot");
    expect(decideVerdict(all(3)).verdict).toBe("Ready for pilot"); // 6/10 everywhere, gates at 3
    expect(decideVerdict(DEMO_ANSWERS).verdict).toBe("Needs work");
  });
  it("hard stops force Not ready even with otherwise perfect answers", () => {
    for (const id of ["adopt_security_compliance", "adopt_production_ownership", "adapt_exec_sponsorship", "access_pii_governance"]) {
      const r = decideVerdict({ ...all(5), [id]: 1 });
      expect(r.verdict).toBe("Not ready");
      expect(r.reasons.join(" ")).toMatch(/Hard stop/);
    }
  });
  it("a Low band is Not ready", () => { expect(decideVerdict(all(2)).verdict).toBe("Not ready"); });
  it("a failed pilot gate blocks Ready", () => {
    const r = decideVerdict({ ...all(4), adopt_human_in_loop: 2 });
    expect(r.verdict).toBe("Needs work");
    expect(r.reasons.join(" ")).toMatch(/Human review/);
  });
  it("the critic can lower but never raise the verdict", () => {
    expect(applyCriticDowngrade("Ready for pilot", "Needs work")).toBe("Needs work");
    expect(applyCriticDowngrade("Needs work", "Ready for pilot")).toBe("Needs work");
    expect(applyCriticDowngrade("Not ready", "Ready for pilot")).toBe("Not ready");
    expect(applyCriticDowngrade("Needs work", undefined)).toBe("Needs work");
  });
});
