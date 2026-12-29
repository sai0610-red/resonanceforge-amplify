/**
 * Deterministic money-threshold checks for the workflow sandbox ("model reads, code decides").
 *
 * The model reads the documents and drafts the reply, but small models miscompare amounts
 * (for example calling a 120 dollar difference "more than 250 dollars"). Code parses the approval
 * limits written in the documents and the amount in the request, compares them, and corrects the
 * decision only when the comparison clearly settles it.
 */

export interface ThresholdRule {
  /** The limit in currency units. */
  limit: number;
  /** true when the rule triggers at the limit itself ("or more", "at least"); false for "above", "more than", "over". */
  inclusive: boolean;
  /** The sentence that states the rule, lower case, used to see what kind of amount it applies to. */
  context: string;
  sentence: string;
}

const NUM = String.raw`(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)\s*(k\b)?`;
const CUR = String.raw`(?:\$|USD\s*|US\$\s*)`;
const WORD = String.raw`(?:\s*(?:dollars|usd)\b)`;
/** A money amount: a currency sign before it or a currency word after it. */
const MONEY = "(?:" + CUR + "\\s*" + NUM + "|" + NUM + WORD + ")";

function toNumber(a?: string, k?: string, b?: string, k2?: string): number | null {
  const raw = a ?? b;
  if (!raw) return null;
  let n = Number(raw.replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  if (k || k2) n *= 1000;
  return n;
}

/** All money amounts in a text, in order. Bare numbers (invoice ids, counts) are ignored. */
export function parseMoneyAmounts(text: string): number[] {
  const re = new RegExp(MONEY, "gi");
  const out: number[] = [];
  for (const m of text.matchAll(re)) {
    const n = toNumber(m[1], m[2], m[3], m[4]);
    if (n !== null) out.push(n);
  }
  return out;
}

function sentences(text: string): string[] {
  return text.replace(/\r\n/g, "\n").split(/\n+|(?<=[.!?])\s+(?=[A-Z"'(])/).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
}

const APPROVAL = /\b(?:approv\w*|sign(?:s|ed)?[- ]?off|authori[sz]\w*|held|hold|escalat\w*|supervisor|manager|director|may|can|released by|receiver|inspector)\b/i;
const ABOVE_STRICT = /\b(?:above|over|more than|greater than|exceed(?:s|ing)?|higher than|larger than|in excess of)\b/i;
const ABOVE_INCL = /\b(?:or more|or above|or greater|or higher|at least|and above|and over)\b|>=|≥/i;
const BELOW = /\b(?:below|under|less than|up to|within|smaller than|lower than|or less|no more than)\b|<=|≤/i;

/**
 * Approval limits stated in the documents, e.g. "approves every work order above 5,000 dollars",
 * "differs from the purchase order by more than $250", "amounts of $1,000 or more need approval",
 * "up to USD 2,500", "exceeding USD 2,500", "at least $10k", "$10k".
 * Only sentences about approval, holding, permission ceilings or escalation count.
 */
export function parseThresholdRules(docs: readonly string[]): ThresholdRule[] {
  const rules: ThresholdRule[] = [];
  for (const doc of docs) {
    for (const s of sentences(doc)) {
      if (!APPROVAL.test(s)) continue;
      for (const m of s.matchAll(new RegExp(MONEY, "gi"))) {
        const limit = toNumber(m[1], m[2], m[3], m[4]);
        if (limit === null || m.index === undefined) continue;
        const before = s.slice(Math.max(0, m.index - 40), m.index);
        const after = s.slice(m.index + m[0].length, m.index + m[0].length + 25);
        let inclusive: boolean | null = null;
        if (ABOVE_INCL.test(before) || ABOVE_INCL.test(after)) inclusive = true;
        else if (ABOVE_STRICT.test(before)) inclusive = false;
        else if (BELOW.test(before) || BELOW.test(after)) {
          // "up to USD 2,500", "or less", "no more than": permission-style ceiling.
          // Escalate when the amount is above the ceiling (strict trigger at the limit).
          inclusive = false;
        }
        if (inclusive === null) continue;
        rules.push({ limit, inclusive, context: s.toLowerCase(), sentence: s });
      }
    }
  }
  return rules;
}

export interface RequestAmount { amount: number; kind: "difference" | "value" }

const DIFF_WORDS = /\b(?:higher|lower|more|less|above|below|over|under|differ\w*|difference|discrepanc\w*|variance|mismatch\w*)\b/i;

/** The money amount the request is about, or null when there is none or more than one distinct amount. */
export function parseRequestAmount(request: string): RequestAmount | null {
  const found: { amount: number; index: number; len: number }[] = [];
  for (const m of request.matchAll(new RegExp(MONEY, "gi"))) {
    const n = toNumber(m[1], m[2], m[3], m[4]);
    if (n !== null && m.index !== undefined) found.push({ amount: n, index: m.index, len: m[0].length });
  }
  if (found.length === 0) return null;
  if (new Set(found.map((f) => f.amount)).size > 1) return null;
  const f = found[0];
  const window = request.slice(Math.max(0, f.index - 30), f.index + f.len + 40);
  return { amount: f.amount, kind: DIFF_WORDS.test(window) ? "difference" : "value" };
}

const DIFF_RULE = /\b(?:differ\w*|difference|discrepanc\w*|variance|mismatch\w*)\b/i;
const STOP = new Set(["that", "this", "with", "from", "before", "after", "must", "every", "approval", "approved", "approves", "dollars", "than", "more", "above", "over", "have", "been", "will", "when", "then", "they", "them", "their", "which", "each", "does", "need", "needs", "should", "please", "release", "released"]);

function ruleApplies(rule: ThresholdRule, req: RequestAmount, request: string): boolean {
  const ruleIsDiff = DIFF_RULE.test(rule.context);
  if (req.kind === "difference") return ruleIsDiff;
  if (ruleIsDiff) return false;
  const words = (t: string) => new Set(t.toLowerCase().match(/[a-z]{4,}/g) ?? []);
  const rw = words(request);
  for (const w of words(rule.context)) if (rw.has(w) && !STOP.has(w)) return true;
  return false;
}

export function triggers(rule: ThresholdRule, amount: number): boolean {
  return rule.inclusive ? amount >= rule.limit : amount > rule.limit;
}

export interface ThresholdOutcome {
  decision: string;
  reason: string | null;
  changed: boolean;
  rule?: ThresholdRule;
  amount?: number;
}

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const ASKS_APPROVAL = /\b(?:approv\w*|sign[- ]?off|authori[sz]\w*|review\w*)\b/i;
const MISSING = /\b(?:missing|no proof|without|not attached|not provided|absent)\b/i;
const isApprove = (d: string) => /\bapprov/i.test(d) && !/\bnot\b/i.test(d);
const isEscalate = (d: string) => /escalat|human|supervisor|manager|review/i.test(d);
const isDecline = (d: string) => /decline|deny|reject/i.test(d);

/**
 * Compare the request amount with the approval limit in code and correct the decision when the
 * comparison settles it:
 * - the amount reaches the limit and the model approved: escalate to a human;
 * - the amount is below the limit, the model escalated or declined, the request asks whether approval
 *   is needed (or the model's reason is about the limit), and nothing is missing: approve, because
 *   this limit does not require approval.
 * Otherwise the model's decision is kept.
 */
export function applyThreshold(decision: string, request: string, docs: readonly string[], modelReason = ""): ThresholdOutcome {
  const keep: ThresholdOutcome = { decision, reason: null, changed: false };
  const req = parseRequestAmount(request);
  if (!req) return keep;
  const rules = parseThresholdRules(docs).filter((r) => ruleApplies(r, req, request));
  if (rules.length === 0 || new Set(rules.map((r) => r.limit + "|" + r.inclusive)).size > 1) return keep;
  const rule = rules[0];
  const hit = triggers(rule, req.amount);
  const cmp = rule.inclusive ? "at or above" : "above";
  const notCmp = rule.inclusive ? "below" : "not above";
  if (hit) {
    if (isApprove(decision)) {
      return { decision: "Escalate to human", reason: "Code check: " + fmt(req.amount) + " is " + cmp + " the " + fmt(rule.limit) + " approval limit, so a person must approve it.", changed: true, rule, amount: req.amount };
    }
    return { ...keep, rule, amount: req.amount };
  }
  if (MISSING.test(request)) return { ...keep, rule, amount: req.amount };
  const modelBlamedLimit = /\b(?:exceed\w*|above|over|more than|threshold|limit|approv\w*)\b/i.test(modelReason);
  if ((isEscalate(decision) || isDecline(decision)) && (ASKS_APPROVAL.test(request) || modelBlamedLimit)) {
    return { decision: "Approve", reason: "Code check: " + fmt(req.amount) + " is " + notCmp + " the " + fmt(rule.limit) + " approval limit, so this limit does not require approval.", changed: true, rule, amount: req.amount };
  }
  return { ...keep, rule, amount: req.amount };
}

/**
 * When the code check changed the decision, the model's draft can still repeat its wrong comparison
 * (for example "this exceeds the 250 dollar limit" for a 120 dollar difference). Replace such a draft
 * with a reply that states the comparison code made. Drafts that do not contradict the check are kept.
 */
export function correctDraft(draft: string, outcome: ThresholdOutcome): { draft: string; changed: boolean } {
  if (!outcome.changed || !outcome.rule || outcome.amount === undefined) return { draft, changed: false };
  const limit = fmt(outcome.rule.limit);
  const amount = fmt(outcome.amount);
  const strict = !outcome.rule.inclusive;
  if (outcome.decision === "Approve") {
    const claimsApproval = /\b(?:requires?|needs?)\b[^.]*\bapprov|\bmust be approved\b|\bmust approve\b|\bneeds? (?:a |the )?(?:\w+ )?approval\b|\bexceeds?\b|\bplease (?:ensure|proceed)[^.]*approv|\bnecessary approval\b|\bapproval (?:is|will be) (?:required|needed)\b/i.test(draft)
      && !/\b(?:does not|doesn't|do not|not|no)\b[^.]*\b(?:require|need)[^.]*approv/i.test(draft);
    // A draft can also restate the approval rule itself ("... must be held and approved by ...") without
    // saying where this amount sits. Next to an Approve decision that reads as if the rule applies here.
    const restatesRule = /\b(?:must|needs? to|has to|have to|requires?)\b[^.]*\b(?:approv\w*|held|hold|reviewed|signed)\b|\b(?:held|hold)\b[^.]*\bapprov/i.test(draft);
    const placesAmount = /\b(?:below|under|not above|within|less than|does not exceed|doesn't exceed|not exceed)\b|\b(?:does not|doesn't|do not|not|no|without)\b[^.]*\b(?:approv\w*|review)\b/i.test(draft);
    if (!claimsApproval && !(restatesRule && !placesAmount)) return { draft, changed: false };
    return { draft: "The amount in this request is " + amount + ", which is " + (strict ? "not above" : "below") + " the " + limit + " approval limit in the documents, so this limit does not require approval.", changed: true };
  }
  if (outcome.decision === "Escalate to human") {
    const saysNoApproval = /\b(?:does not|doesn't|do not|not|no)\b[^.]*\b(?:require|need)[^.]*approv/i.test(draft);
    if (!saysNoApproval) return { draft, changed: false };
    return { draft: "The amount in this request is " + amount + ", which is " + (strict ? "above" : "at or above") + " the " + limit + " approval limit in the documents, so a person must approve it.", changed: true };
  }
  return { draft, changed: false };
}
