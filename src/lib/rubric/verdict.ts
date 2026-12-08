import { QUESTION_BY_ID, type Answers } from "./questions";
import { score, type Scores } from "./score";

export type Verdict = "Ready for pilot" | "Needs work" | "Not ready";

/** An answer at or below the floor blocks any pilot. */
export const HARD_STOPS: Readonly<Record<string, number>> = {
  adopt_security_compliance: 1,
  adopt_production_ownership: 1,
  adapt_exec_sponsorship: 1,
  access_pii_governance: 1,
};

/** Each of these must be at least 3 for "Ready for pilot". */
export const PILOT_GATES: readonly string[] = [
  "access_data_quality",
  "adapt_exec_sponsorship",
  "adopt_security_compliance",
  "adopt_human_in_loop",
  "adopt_production_ownership",
];
export const PILOT_GATE_MIN = 3;
export const READY_DIMENSION_MIN = 6;

export interface VerdictResult { verdict: Verdict; scores: Scores; reasons: string[] }

export function decideVerdict(answers: Answers): VerdictResult {
  const scores = score(answers);
  const reasons: string[] = [];
  for (const [id, floor] of Object.entries(HARD_STOPS)) {
    if (answers[id] <= floor) reasons.push(`Hard stop: ${QUESTION_BY_ID.get(id)?.shortLabel} is ${answers[id]}/5.`);
  }
  if (scores.band === "Low") reasons.push(`Overall readiness is Low (mean ${scores.mean}/10).`);
  if (reasons.length) return { verdict: "Not ready", scores, reasons };

  for (const d of ["access", "adapt", "adopt"] as const) {
    if (scores[d] < READY_DIMENSION_MIN) reasons.push(`${d.toUpperCase()} is ${scores[d]}/10; a pilot needs ${READY_DIMENSION_MIN}.`);
  }
  for (const id of PILOT_GATES) {
    if (answers[id] < PILOT_GATE_MIN) reasons.push(`${QUESTION_BY_ID.get(id)?.shortLabel} is ${answers[id]}/5; a pilot needs ${PILOT_GATE_MIN}.`);
  }
  return reasons.length ? { verdict: "Needs work", scores, reasons } : { verdict: "Ready for pilot", scores, reasons: ["All dimensions and pilot gates pass."] };
}

const RANK: Record<Verdict, number> = { "Not ready": 0, "Needs work": 1, "Ready for pilot": 2 };

/** The Critic agent may lower the code's verdict, never raise it. */
export function applyCriticDowngrade(codeVerdict: Verdict, criticVerdict: Verdict | undefined): Verdict {
  if (!criticVerdict) return codeVerdict;
  return RANK[criticVerdict] < RANK[codeVerdict] ? criticVerdict : codeVerdict;
}
