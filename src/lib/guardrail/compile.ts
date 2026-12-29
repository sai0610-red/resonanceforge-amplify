/**
 * Deterministic SOP → Guardrail Pack compiler.
 * Code finds control sentences and types them. The model is never required for a compile.
 * Every rule stores sourceSentence exactly as it appears in the SOP.
 */
import { createHash } from "node:crypto";
import type {
  CompiledRule,
  GuardrailDecision,
  GuardrailPack,
  NeedsReviewItem,
  RuleType,
  StepMapEntry,
  StepLabel,
} from "./types";
import {
  amountKindOf,
  guessApproverRole,
  inclusivityAround,
  moneyMatches,
  splitSentences,
  ABOVE_INCL,
  ABOVE_STRICT,
  BELOW_INCL,
  APPROVAL,
} from "./money";

export interface SourceDoc {
  name: string;
  text: string;
}

function ruleKey(type: RuleType, sentence: string): string {
  return createHash("sha256").update(type + "\0" + sentence).digest("hex").slice(0, 16);
}

function sourceHash(docs: SourceDoc[]): string {
  const canonical = docs.map((d) => d.name + "\n" + d.text).join("\n---\n");
  return createHash("sha256").update(canonical).digest("hex");
}

export function packHashOf(rules: CompiledRule[]): string {
  const confirmed = rules
    .filter((r) => r.reviewStatus === "confirmed" || r.reviewStatus === "edited")
    .map((r) => ({
      ruleKey: r.ruleKey,
      type: r.type,
      params: r.params,
      effect: r.effect,
      sourceSentence: r.sourceSentence,
    }))
    .sort((a, b) => a.ruleKey.localeCompare(b.ruleKey));
  return createHash("sha256").update(JSON.stringify(confirmed)).digest("hex");
}

const PERMISSION = /\b(?:may|can|is allowed to|are allowed to|is permitted to)\b/i;
const PROHIBITION = /\b(?:may not|must not|must never|shall not|cannot|can not|is not allowed to|are not allowed to|must never)\b/i;
const EVIDENCE = /\b(?:need|needs|require|requires|required|must (?:have|include|attach|provide)|without (?:that|this|the)|if .{0,40}missing|missing from)\b/i;
const HOLD_CONSEQUENCE = /\b(?:stay on hold|remain on hold|held|on hold|stop|cannot (?:proceed|release)|do not (?:release|issue|submit))\b/i;
const REQUEST_CONSEQUENCE = /\b(?:request(?:s|ed)?|asks?|ask the|obtain|get a copy)\b/i;
const SEGREGATION = /\b(?:second (?:[a-z]+\s+)?(?:clerk|person|reviewer|approver|engineer|check)|checked by a second|two[- ]person|dual control|different (?:person|clerk)|segregat)\b/i;
const RULE_LIKE = /\b(?:approv\w*|may not|must not|must |may |need|needs|require|up to|above|over|exceed|at least|or more|or less|hold|held|second clerk|without)\b/i;

function tryPermissionLimit(sentence: string, docName: string): CompiledRule | null {
  if (!PERMISSION.test(sentence)) return null;
  if (PROHIBITION.test(sentence)) return null;
  const amounts = moneyMatches(sentence);
  if (amounts.length === 0) return null;
  // Prefer "up to X" / "or less" amounts for permission limits
  let chosen = amounts[0];
  let inclusive = true;
  for (const a of amounts) {
    const kind = inclusivityAround(sentence, a.index, a.len);
    if (kind === "incl_below" || kind === "strict_below") {
      chosen = a;
      inclusive = kind === "incl_below" || BELOW_INCL.test(sentence);
      break;
    }
  }
  // Also accept "up to USD X" even when inclusivityAround got it via BELOW_INCL
  if (!/\bup to\b/i.test(sentence) && !BELOW_INCL.test(sentence) && !/\bor less\b/i.test(sentence)) {
    // "may issue ... of X" without up-to is weak; skip unless clear
    if (!/\bof (?:up to )?/i.test(sentence)) return null;
  }
  const roleMatch =
    sentence.match(/\b(?:a|an|the)\s+([a-z][a-z\s-]{1,40}?)\s+(?:may|can|is allowed)/i) ||
    sentence.match(/^([A-Z][a-z]+(?:\s+[a-z]+)*)\s+(?:may|can)\b/);
  const role = (roleMatch?.[1] ?? "staff").replace(/\s+/g, " ").trim().toLowerCase();
  const actionMatch = sentence.match(/\b(?:may|can)\s+(.{5,60}?)(?:\s+for\b|\s+of\b|\s+up to\b|\.|$)/i);
  const action = (actionMatch?.[1] ?? "act").replace(/\s+/g, " ").trim().toLowerCase();
  return {
    ruleKey: ruleKey("permission_limit", sentence),
    type: "permission_limit",
    params: {
      role,
      action,
      limit: chosen.amount,
      inclusive: inclusive || /\bup to\b|\bor less\b|\bno more than\b/i.test(sentence),
      amountKind: amountKindOf(sentence),
    },
    effect: "Needs approval",
    sourceSentence: sentence,
    documentName: docName,
    extractedBy: "parser",
    reviewStatus: "proposed",
  };
}

function tryAmountThreshold(sentence: string, docName: string): CompiledRule | null {
  if (!APPROVAL.test(sentence)) return null;
  // Skip pure permission "may ... up to" sentences (handled by permission_limit)
  if (PERMISSION.test(sentence) && (BELOW_INCL.test(sentence) || /\bup to\b/i.test(sentence))) return null;
  if (PROHIBITION.test(sentence)) return null;
  const amounts = moneyMatches(sentence);
  if (amounts.length === 0) return null;

  for (const a of amounts) {
    const kind = inclusivityAround(sentence, a.index, a.len);
    // "costs of $750 or less" is a below-limit permission for the lead inspector — skip for threshold
    if (kind === "incl_below" || kind === "strict_below") continue;
    if (kind === null) {
      // "appeals for services billed at least $10k" — ABOVE_INCL should catch "at least"
      // "scrap or rework costs over $750 need ..." — ABOVE_STRICT catches "over"
      continue;
    }
    const inclusive = kind === "incl_above";
    const effect: GuardrailDecision = "Needs approval";
    return {
      ruleKey: ruleKey("amount_threshold", sentence),
      type: "amount_threshold",
      params: {
        subject: undefined,
        amountKind: amountKindOf(sentence),
        limit: a.amount,
        inclusive,
        approverRole: guessApproverRole(sentence),
      },
      effect,
      sourceSentence: sentence,
      documentName: docName,
      extractedBy: "parser",
      reviewStatus: "proposed",
    };
  }
  // Fallback: "or less" paired with a higher-threshold sentence is not an amount_threshold
  // Handle "costs over $750 need X" when inclusivityAround missed because of word order
  for (const a of amounts) {
    const before = sentence.slice(Math.max(0, a.index - 40), a.index);
    const after = sentence.slice(a.index + a.len, a.index + a.len + 40);
    if (ABOVE_STRICT.test(before) || ABOVE_STRICT.test(after) || ABOVE_INCL.test(before) || ABOVE_INCL.test(after)) {
      const inclusive = ABOVE_INCL.test(before) || ABOVE_INCL.test(after);
      return {
        ruleKey: ruleKey("amount_threshold", sentence),
        type: "amount_threshold",
        params: {
          amountKind: amountKindOf(sentence),
          limit: a.amount,
          inclusive,
          approverRole: guessApproverRole(sentence),
        },
        effect: "Needs approval",
        sourceSentence: sentence,
        documentName: docName,
        extractedBy: "parser",
        reviewStatus: "proposed",
      };
    }
  }
  return null;
}

function tryProhibition(sentence: string, docName: string): CompiledRule | null {
  if (!PROHIBITION.test(sentence)) return null;
  // "must not" / "may not" / "staff must not upload..."
  const actionMatch =
    sentence.match(/\b(?:may not|must not|must never|shall not|cannot|can not)\s+(.{5,80}?)(?:\.|$)/i) ||
    sentence.match(/\b(?:is not allowed to|are not allowed to|do not|don't)\s+(.{5,80}?)(?:\.|$)/i);
  const forbiddenAction = (actionMatch?.[1] ?? sentence).replace(/\s+/g, " ").trim();
  const hasApprover = /\bwithout approval\b|\bwith approval from\b/i.test(sentence);
  const objectMatch = sentence.match(/\b(?:into|to|with)\s+(.{3,40}?)(?:\.|$|,)/i);
  return {
    ruleKey: ruleKey("prohibition", sentence),
    type: "prohibition",
    params: {
      forbiddenAction,
      object: objectMatch?.[1]?.trim(),
      approverRole: hasApprover ? guessApproverRole(sentence) ?? "approver" : undefined,
    },
    effect: hasApprover ? "Needs approval" : "Block",
    sourceSentence: sentence,
    documentName: docName,
    extractedBy: "parser",
    reviewStatus: "proposed",
  };
}

function tryRequiredEvidence(sentence: string, docName: string): CompiledRule | null {
  if (!EVIDENCE.test(sentence)) return null;
  if (PROHIBITION.test(sentence) && !/\bwithout\b/i.test(sentence)) return null;
  // Skip pure money approval sentences
  if (moneyMatches(sentence).length > 0 && APPROVAL.test(sentence) && !/\bwithout\b|\bmissing\b/i.test(sentence)) return null;

  const missing = /\b(?:without (?:that |this |the )?([a-z0-9][a-z0-9\s-]{2,50}?)(?:\.|$|,)|if (?:the )?([a-z0-9][a-z0-9\s-]{2,50}?) is missing|([a-z0-9][a-z0-9\s-]{2,50}?) (?:is|are) missing)\b/i.exec(sentence);
  const needMatch = sentence.match(/\b(?:need|needs|require|requires|required|must (?:have|include|attach|provide))\s+(?:a |an |the )?(.{3,60}?)(?:\.|,| without| before| after|$)/i);

  const requiredItem = (missing?.[1] || missing?.[2] || missing?.[3] || needMatch?.[1] || "").replace(/\s+/g, " ").trim().toLowerCase();
  if (!requiredItem || requiredItem.length < 3) return null;
  // Avoid compiling soft process / PPE / approval sentences as evidence rules
  if (/^approval\b|^review\b|^sign/.test(requiredItem) && !/number|letter|photo|authorization|form|packet|document|proof/.test(requiredItem)) {
    return null;
  }
  if (/\bsafety glasses\b|\bcredentials\b|\bbadge\b/i.test(sentence) && !/\bwithout\b|\bmissing\b/i.test(sentence)) return null;
  if (/\bneed(?:s)? the\b.{0,40}\bto approve\b/i.test(sentence)) return null;
  if (/\bmore than\s+\d+\s+production\b/i.test(sentence)) return null;

  const consequence = HOLD_CONSEQUENCE.test(sentence) ? "hold" : REQUEST_CONSEQUENCE.test(sentence) ? "request" : /\bwithout\b/i.test(sentence) ? "hold" : "request";
  const actionMatch = sentence.match(/^(.{5,60}?)\s+(?:need|needs|require)/i);
  const action = (actionMatch?.[1] ?? "this action").replace(/\s+/g, " ").trim().toLowerCase();

  return {
    ruleKey: ruleKey("required_evidence", sentence),
    type: "required_evidence",
    params: { action, requiredItem, consequence },
    effect: consequence === "hold" ? "Block" : "Request info",
    sourceSentence: sentence,
    documentName: docName,
    extractedBy: "parser",
    reviewStatus: "proposed",
  };
}

function trySegregation(sentence: string, docName: string): CompiledRule | null {
  if (!SEGREGATION.test(sentence)) return null;
  const roleMatch = sentence.match(/\bsecond\s+([a-z]+)\b/i);
  const actionMatch = sentence.match(/^(.{5,60}?)\s+(?:is checked|are checked|must be checked|is reviewed)/i)
    || sentence.match(/\b(?:every|each)\s+(.{3,40}?)\s+(?:is|are|must be)\s+checked/i);
  return {
    ruleKey: ruleKey("segregation_of_duties", sentence),
    type: "segregation_of_duties",
    params: {
      action: (actionMatch?.[1] ?? "this action").replace(/\s+/g, " ").trim().toLowerCase(),
      secondRole: roleMatch?.[1]?.toLowerCase(),
      differentPerson: true,
    },
    effect: "Needs approval",
    sourceSentence: sentence,
    documentName: docName,
    extractedBy: "parser",
    reviewStatus: "proposed",
  };
}


function tryBelowReleasePermission(sentence: string, docName: string): CompiledRule | null {
  // "Holds with scrap or rework costs of $750 or less are released by the lead inspector."
  if (!/\bor less\b|\bno more than\b|\bup to\b/i.test(sentence)) return null;
  if (!/\breleased by\b|\bmay\b|\bcan\b/i.test(sentence)) return null;
  const amounts = moneyMatches(sentence);
  if (amounts.length === 0) return null;
  const a = amounts[0];
  const roleMatch = sentence.match(/\breleased by\s+(?:the\s+)?([a-z][a-z\s-]{2,40}?)(?:\.|$)/i)
    || sentence.match(/\b(?:a|an|the)\s+([a-z][a-z\s-]{1,40}?)\s+(?:may|can)/i);
  if (!roleMatch) return null;
  return {
    ruleKey: ruleKey("permission_limit", sentence),
    type: "permission_limit",
    params: {
      role: roleMatch[1].replace(/\s+/g, " ").trim().toLowerCase(),
      action: "release",
      limit: a.amount,
      inclusive: true,
      amountKind: amountKindOf(sentence),
    },
    effect: "Needs approval",
    sourceSentence: sentence,
    documentName: docName,
    extractedBy: "parser",
    reviewStatus: "proposed",
  };
}

const TRY_ORDER: Array<(s: string, d: string) => CompiledRule | null> = [
  tryProhibition,
  tryPermissionLimit,
  tryBelowReleasePermission,
  trySegregation,
  tryRequiredEvidence,
  tryAmountThreshold,
];

function buildStepMap(docs: SourceDoc[], rules: CompiledRule[]): StepMapEntry[] {
  const entries: StepMapEntry[] = [];
  for (const doc of docs) {
    for (const sentence of splitSentences(doc.text)) {
      if (sentence.length < 20) continue;
      // Skip purpose/housekeeping fluff
      if (/^(?:purpose|scope|housekeeping|tools|staff|safety|ownership|budget|monitoring|records|logging|matching|intake|queue|preparation|arrival|temperature|damaged|raising|disposition|checks)\.?$/i.test(sentence)) continue;
      const attached = rules.filter((r) => r.sourceSentence === sentence);
      let label: StepLabel = "Can be automated";
      if (attached.some((r) => r.type === "prohibition")) label = "Never automate";
      else if (attached.some((r) => r.type === "amount_threshold" || r.type === "permission_limit" || r.type === "segregation_of_duties" || r.type === "required_evidence")) {
        label = "Needs a person";
      } else if (APPROVAL.test(sentence) || PROHIBITION.test(sentence)) {
        label = "Needs a person";
      }
      // Only include sentences that look like process steps
      if (attached.length === 0 && !RULE_LIKE.test(sentence) && sentence.length < 40) continue;
      if (attached.length === 0 && !/\b(?:approv|must|may|need|require|check|release|hold|submit|issue|upload|paste|return|scrap|rework)\b/i.test(sentence)) continue;
      entries.push({
        step: sentence,
        documentName: doc.name,
        label,
        ruleKeys: attached.map((r) => r.ruleKey),
      });
    }
  }
  return entries;
}

/**
 * Compile a Guardrail Pack draft from SOP documents.
 * Pure code: no model call. Rules start as reviewStatus "proposed".
 */
export function compileGuardrailPack(docs: SourceDoc[], opts?: { version?: number; autoConfirm?: boolean }): GuardrailPack {
  const rules: CompiledRule[] = [];
  const needsReview: NeedsReviewItem[] = [];
  const seen = new Set<string>();

  for (const doc of docs) {
    for (const sentence of splitSentences(doc.text)) {
      let matched: CompiledRule | null = null;
      for (const tryFn of TRY_ORDER) {
        matched = tryFn(sentence, doc.name);
        if (matched) break;
      }
      if (matched) {
        if (seen.has(matched.ruleKey)) continue;
        seen.add(matched.ruleKey);
        if (opts?.autoConfirm) matched = { ...matched, reviewStatus: "confirmed" };
        rules.push(matched);
        continue;
      }
      // Rule-like but untyped → Needs review
      if (sentence.length >= 40 && RULE_LIKE.test(sentence) && (APPROVAL.test(sentence) || PROHIBITION.test(sentence) || EVIDENCE.test(sentence) || moneyMatches(sentence).length > 0)) {
        // Avoid flagging sentences we already covered under a different parse
        needsReview.push({
          sentence,
          documentName: doc.name,
          reason: "Looks like a control sentence but could not be typed into a v1 rule.",
        });
      }
    }
  }

  // Drop needs-review entries that were successfully compiled from the same sentence
  const compiledSentences = new Set(rules.map((r) => r.sourceSentence));
  const filteredReview = needsReview.filter((n) => !compiledSentences.has(n.sentence));

  const stepMap = buildStepMap(docs, rules);
  const status = opts?.autoConfirm ? "confirmed" : "draft";
  const hash = opts?.autoConfirm ? packHashOf(rules) : "";

  return {
    version: opts?.version ?? 1,
    status,
    sourceHash: sourceHash(docs),
    packHash: hash,
    rules,
    needsReview: filteredReview,
    stepMap,
    tests: [],
  };
}

/** Confirm all proposed rules (demo / proof helper). */
export function confirmAll(pack: GuardrailPack): GuardrailPack {
  const rules = pack.rules.map((r) =>
    r.reviewStatus === "rejected" ? r : { ...r, reviewStatus: "confirmed" as const },
  );
  return {
    ...pack,
    status: "confirmed",
    rules,
    packHash: packHashOf(rules),
  };
}

/** Confirmed (and edited) rules only — what the evaluator enforces. */
export function enforcedRules(pack: GuardrailPack): CompiledRule[] {
  return pack.rules.filter((r) => r.reviewStatus === "confirmed" || r.reviewStatus === "edited");
}
