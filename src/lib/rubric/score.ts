import { DIMENSIONS, QUESTIONS, type Answers, type Dimension, type Question } from "./questions";

export type Band = "Low" | "Medium" | "High";
export interface Scores { access: number; adapt: number; adopt: number; mean: number; band: Band }
export interface Gap { questionId: string; label: string; answer: number; hint: string }

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));

/** Dimension score 1-10: round(average answer x 2). */
export function dimensionScore(values: readonly number[]): number {
  const avg = values.reduce((a, b) => a + b, 0) / values.length;
  return clamp(Math.round(avg * 2), 1, 10);
}

export function band(mean: number): Band {
  if (mean < 4.5) return "Low";
  if (mean < 7.5) return "Medium";
  return "High";
}

export function questionsFor(d: Dimension): Question[] {
  return QUESTIONS.filter((q) => q.dimension === d);
}

export function score(answers: Answers): Scores {
  const s = Object.fromEntries(
    DIMENSIONS.map((d) => [d, dimensionScore(questionsFor(d).map((q) => answers[q.id]))]),
  ) as Record<Dimension, number>;
  const mean = Math.round(((s.access + s.adapt + s.adopt) / 3) * 10) / 10;
  return { ...s, mean, band: band(mean) };
}

/** The weakest answers: every answer of 3 or less (up to 5), else the 3 lowest. Ties sort by id. */
export function topGaps(answers: Answers): Gap[] {
  const sorted = [...QUESTIONS].sort((a, b) => answers[a.id] - answers[b.id] || a.id.localeCompare(b.id));
  const weak = sorted.filter((q) => answers[q.id] <= 3);
  const picked = weak.length >= 3 ? weak.slice(0, 5) : sorted.slice(0, 3);
  return picked.map((q) => ({ questionId: q.id, label: q.shortLabel, answer: answers[q.id], hint: q.gapHint }));
}
