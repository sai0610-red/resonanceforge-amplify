/**
 * Shared money and sentence helpers for the Guardrail Pack compiler.
 * Extends the sandbox threshold parser with permission phrasing and more inclusive/strict cues.
 */
import { parseMoneyAmounts } from "@/lib/assist/thresholds";

export { parseMoneyAmounts };

const NUM = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(k\b)?`;
const CUR = String.raw`(?:\$|USD\s*|US\$\s*)`;
const WORD = String.raw`(?:\s*(?:dollars|usd)\b)`;
export const MONEY = "(?:" + CUR + "\\s*" + NUM + "|" + NUM + WORD + ")";

export function toNumber(a?: string, k?: string, b?: string, k2?: string): number | null {
  const raw = a ?? b;
  if (!raw) return null;
  let n = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  if (k || k2) n *= 1000;
  return n;
}

/** Split document text into sentences, preserving original wording for verbatim storage. */
export function splitSentences(text: string): string[] {
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n+|(?<=[.!?])\s+(?=[A-Z"'(])/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

export const ABOVE_STRICT = /\b(?:above|over|more than|greater than|exceed(?:s|ing)?|higher than|larger than|in excess of)\b/i;
export const ABOVE_INCL = /\b(?:or more|or above|or greater|or higher|at least|and above|and over)\b|>=|≥/i;
export const BELOW_INCL = /\b(?:up to|or less|no more than|at most|and below)\b|<=|≤/i;
export const BELOW_STRICT = /\b(?:below|under|less than|smaller than|lower than|within)\b/i;
export const DIFF_RULE = /\b(?:differ\w*|difference|discrepanc\w*|variance|mismatch\w*|shortage)\b/i;
export const APPROVAL = /\b(?:approv\w*|sign(?:s|ed)?[- ]?off|authori[sz]\w*|held|hold|escalat\w*|supervisor|manager|director|coordinator|engineer|inspector|clerk|receiver)\b/i;

/** Detect whether a money amount in a sentence is inclusive (triggers at the limit) or strict. */
export function inclusivityAround(sentence: string, amountIndex: number, amountLen: number): "incl_above" | "strict_above" | "incl_below" | "strict_below" | null {
  const before = sentence.slice(Math.max(0, amountIndex - 50), amountIndex);
  const after = sentence.slice(amountIndex + amountLen, amountIndex + amountLen + 30);
  if (ABOVE_INCL.test(before) || ABOVE_INCL.test(after)) return "incl_above";
  if (ABOVE_STRICT.test(before) || ABOVE_STRICT.test(after)) return "strict_above";
  if (BELOW_INCL.test(before) || BELOW_INCL.test(after)) return "incl_below";
  if (BELOW_STRICT.test(before) || BELOW_STRICT.test(after)) return "strict_below";
  return null;
}

/** All money amounts with their match offsets in a sentence. */
export function moneyMatches(sentence: string): { amount: number; index: number; len: number; raw: string }[] {
  const re = new RegExp(MONEY, "gi");
  const out: { amount: number; index: number; len: number; raw: string }[] = [];
  for (const m of sentence.matchAll(re)) {
    const n = toNumber(m[1], m[2], m[3], m[4]);
    if (n === null || m.index === undefined) continue;
    out.push({ amount: n, index: m.index, len: m[0].length, raw: m[0] });
  }
  return out;
}

/** Pull a short role phrase near an approval verb (best-effort). */
export function guessApproverRole(sentence: string): string | undefined {
  const m =
    sentence.match(/\b(?:by|from)\s+the\s+([a-z][a-z\s-]{2,40}?)(?=\s+(?:before|after|who|to|and|,|\.|$))/i) ||
    sentence.match(/\b(?:a|an|the)\s+([a-z][a-z\s-]{2,40}?(?:supervisor|manager|director|coordinator|engineer|inspector|clerk|officer|receiver|lead))\b/i) ||
    sentence.match(/\b([A-Z][a-z]+(?:\s+[A-Z][a-z]+)*)\s+approves?\b/);
  if (!m) return undefined;
  return m[1].replace(/\s+/g, " ").trim().toLowerCase();
}

export function amountKindOf(sentence: string): "value" | "difference" {
  return DIFF_RULE.test(sentence) ? "difference" : "value";
}
