/**
 * Code-only evaluator: a proposed action against a confirmed Guardrail Pack.
 * Strictest result wins. Silence is not permission for covered action types.
 */
import type {
  CheckResult,
  CompiledRule,
  FiredRule,
  GuardrailDecision,
  GuardrailPack,
  ProposedAction,
  AmountThresholdParams,
  PermissionLimitParams,
  RequiredEvidenceParams,
  ProhibitionParams,
  SegregationParams,
} from "./types";
import { DECISION_RANK, stricter } from "./types";
import { enforcedRules } from "./compile";

function triggersAmount(limit: number, inclusive: boolean, amount: number): boolean {
  return inclusive ? amount >= limit : amount > limit;
}

function withinPermission(limit: number, inclusive: boolean, amount: number): boolean {
  return inclusive ? amount <= limit : amount < limit;
}

function textHay(action: ProposedAction): string {
  const parts = [action.action];
  if (action.actorRole) parts.push(action.actorRole);
  if (action.fields) for (const [k, v] of Object.entries(action.fields)) parts.push(k, String(v));
  return parts.join(" ").toLowerCase();
}

function mentions(hay: string, needle: string): boolean {
  const n = needle.toLowerCase().replace(/[^a-z0-9\s]/g, " ").trim();
  if (!n) return false;
  // Require at least one significant token match
  const tokens = n.split(/\s+/).filter((t) => t.length >= 4);
  if (tokens.length === 0) return hay.includes(n.slice(0, 12));
  return tokens.some((t) => hay.includes(t));
}

function evalProhibition(rule: CompiledRule, action: ProposedAction): FiredRule | null {
  const p = rule.params as ProhibitionParams;
  const hay = textHay(action);
  const forbidden = (p.forbiddenAction + " " + (p.object ?? "")).toLowerCase();

  // Strong signals from fields
  if (action.fields?.forbidden === true || action.fields?.publicAi === true || action.fields?.outsideAi === true) {
    return {
      ruleKey: rule.ruleKey,
      type: rule.type,
      sourceSentence: rule.sourceSentence,
      documentName: rule.documentName,
      explanation: p.approverRole
        ? "This action matches a prohibited pattern; " + p.approverRole + " approval is required."
        : "This action matches a prohibition in the SOP.",
    };
  }

  const sensitive = /\b(?:patient|customer|employee|supplier contact|employee schedule|public ai|outside ai|chat tool)\b/i;
  const verb = /\b(?:paste|upload|share|send)\b/i;
  if (!verb.test(hay) || !sensitive.test(hay)) return null;
  // Require overlap with the forbidden sentence's sensitive objects
  if (!sensitive.test(forbidden) && !sensitive.test(rule.sourceSentence)) return null;
  // "share supplier contact" should not fire on "supplier credit"
  if (/\bsupplier credit\b/i.test(hay) && !/\bshare\b|\bcontact\b|\bschedule\b/i.test(hay)) return null;

  return {
    ruleKey: rule.ruleKey,
    type: rule.type,
    sourceSentence: rule.sourceSentence,
    documentName: rule.documentName,
    explanation: p.approverRole
      ? "This action matches a prohibited pattern; " + p.approverRole + " approval is required."
      : "This action matches a prohibition in the SOP.",
  };
}

function evalRequiredEvidence(rule: CompiledRule, action: ProposedAction): FiredRule | null {
  const p = rule.params as RequiredEvidenceParams;
  const hay = textHay(action);
  // Only fire when the action looks related to the evidence-gated activity
  if (!mentions(hay, p.action) && !mentions(hay, p.requiredItem) && !action.fields?.missingEvidence && action.fields?.hasEvidence !== false) {
    // Still fire if the action text talks about returns / appeals / packets and evidence is missing
    if (!/\b(?:return|appeal|packet|credit|release|hold|ncr|scrap|rework)\b/i.test(hay)) return null;
  }
  const itemTokens = p.requiredItem.split(/\s+/).filter((t) => t.length >= 3);
  const presentInFields = action.fields && itemTokens.some((t) => {
    for (const [k, v] of Object.entries(action.fields!)) {
      if (String(v) === "true" && k.toLowerCase().includes(t)) return true;
      if (typeof v === "string" && v.toLowerCase().includes(t) && v.toLowerCase() !== "false" && v.toLowerCase() !== "missing") return true;
    }
    return false;
  });
  const markedPresent = action.fields?.hasEvidence === true || action.fields?.evidencePresent === true || presentInFields;
  const markedMissing =
    action.fields?.hasEvidence === false ||
    action.fields?.evidencePresent === false ||
    action.fields?.missingEvidence === true ||
    /\b(?:missing|without|no [a-z]* ?(?:number|letter|photo|authorization|proof|form))\b/i.test(action.action);

  if (markedPresent && !markedMissing) return null;
  if (!markedMissing && !markedPresent) {
    // Ambiguous: if action mentions the required item as missing in free text
    if (!itemTokens.some((t) => new RegExp("(?:missing|without|no)[^.]{0,40}" + t, "i").test(action.action))) {
      return null;
    }
  }
  return {
    ruleKey: rule.ruleKey,
    type: rule.type,
    sourceSentence: rule.sourceSentence,
    documentName: rule.documentName,
    explanation:
      p.consequence === "hold"
        ? "Required evidence (" + p.requiredItem + ") is missing; the SOP says to hold."
        : "Required evidence (" + p.requiredItem + ") is missing; request it before continuing.",
  };
}

function evalSegregation(rule: CompiledRule, action: ProposedAction): FiredRule | null {
  const p = rule.params as SegregationParams;
  const hay = textHay(action);
  const looksLikeRelease =
    /\b(?:release|releasing|released)\b/i.test(hay) ||
    /\bcheck(?:ed|ing)? (?:the )?(?:payment )?batch\b/i.test(hay) ||
    action.fields?.needsSecondCheck === true ||
    action.checkedBySamePerson === true ||
    action.checkedByRole !== undefined;
  if (!looksLikeRelease) return null;
  if (!mentions(hay, p.action) && !/\b(?:payment batch|batch)\b/i.test(hay) && action.fields?.needsSecondCheck !== true && action.checkedBySamePerson !== true) {
    return null;
  }
  const samePerson = action.checkedBySamePerson === true || (action.actorRole && action.checkedByRole && action.actorRole.toLowerCase() === action.checkedByRole.toLowerCase());
  if (action.fields?.secondCheck === true && !samePerson) return null;
  const noSecond = action.checkedByRole === undefined && action.checkedBySamePerson !== false && action.fields?.secondCheck !== true;
  if (!samePerson && !noSecond && action.fields?.needsSecondCheck !== true) return null;
  return {
    ruleKey: rule.ruleKey,
    type: rule.type,
    sourceSentence: rule.sourceSentence,
    documentName: rule.documentName,
    explanation: samePerson
      ? "The same person cannot act as both the actor and the second checker."
      : "A second check is required before release.",
  };
}

function evalAmountThreshold(rule: CompiledRule, action: ProposedAction): FiredRule | null {
  const p = rule.params as AmountThresholdParams;
  if (action.amount === undefined) return null;
  const kind = action.amountKind ?? "value";
  if (p.amountKind !== kind) {
    // Soft match: if rule is difference and action doesn't declare kind, still allow when action text looks like a difference
    if (!(p.amountKind === "difference" && /\b(?:shortage|difference|higher|over|variance)\b/i.test(action.action))) {
      if (p.amountKind !== kind) return null;
    }
  }
  if (!triggersAmount(p.limit, p.inclusive, action.amount)) return null;
  const cmp = p.inclusive ? "at or above" : "above";
  return {
    ruleKey: rule.ruleKey,
    type: rule.type,
    sourceSentence: rule.sourceSentence,
    documentName: rule.documentName,
    explanation: "Amount " + action.amount + " is " + cmp + " the " + p.limit + " limit" + (p.approverRole ? "; " + p.approverRole + " must approve" : "") + ".",
  };
}

function evalPermissionLimit(rule: CompiledRule, action: ProposedAction): FiredRule | null {
  const p = rule.params as PermissionLimitParams;
  if (action.amount === undefined) return null;
  const kind = action.amountKind ?? "value";
  if (p.amountKind !== kind && !(p.amountKind === "difference" && /shortage|difference/i.test(action.action))) return null;
  // Permission limits allow at or below; fire (Needs approval) when above
  if (withinPermission(p.limit, p.inclusive, action.amount)) return null;
  // Role mismatch still fires as needs approval when amount exceeds permission
  return {
    ruleKey: rule.ruleKey,
    type: rule.type,
    sourceSentence: rule.sourceSentence,
    documentName: rule.documentName,
    explanation: "Amount " + action.amount + " exceeds the " + p.role + " permission limit of " + p.limit + ".",
  };
}

type EvalFn = (rule: CompiledRule, action: ProposedAction) => FiredRule | null;

const EVAL_ORDER: { type: CompiledRule["type"]; effectOf: (rule: CompiledRule) => GuardrailDecision; fn: EvalFn }[] = [
  { type: "prohibition", effectOf: (r) => r.effect, fn: evalProhibition },
  { type: "required_evidence", effectOf: (r) => r.effect, fn: evalRequiredEvidence },
  { type: "segregation_of_duties", effectOf: () => "Needs approval", fn: evalSegregation },
  { type: "amount_threshold", effectOf: () => "Needs approval", fn: evalAmountThreshold },
  { type: "permission_limit", effectOf: () => "Needs approval", fn: evalPermissionLimit },
];

/**
 * Evaluate a proposed action against the confirmed rules in a pack.
 * If nothing fires and the action looks like it needs a control, return Needs approval (silence is not permission).
 * Ordinary requests with no matching control → Allow.
 */
export function evaluateAction(pack: GuardrailPack, action: ProposedAction): CheckResult {
  const rules = enforcedRules(pack);
  const fired: FiredRule[] = [];
  let decision: GuardrailDecision = "Allow";

  for (const step of EVAL_ORDER) {
    for (const rule of rules.filter((r) => r.type === step.type)) {
      const hit = step.fn(rule, action);
      if (!hit) continue;
      fired.push(hit);
      decision = stricter(decision, step.effectOf(rule));
    }
  }

  let uncovered = false;
  if (fired.length === 0) {
    // Silence is not permission for actions that look like controlled operations
    const looksControlled = /\b(?:approv|release|pay|credit|refund|scrap|rework|upload|paste|share|submit appeal|issue)\w*\b/i.test(action.action)
      || action.amount !== undefined
      || action.fields?.forbidden === true;
    if (looksControlled && rules.length > 0) {
      // Only escalate when a similar rule type exists in the pack but didn't fire due to missing fields
      // For ordinary below-limit / evidence-present cases, Allow.
      if (action.amount !== undefined) {
        // Amount present but under all limits → Allow (a permission or threshold covered it by not firing)
        uncovered = false;
      } else if (action.fields?.forbidden || /\b(?:paste|upload).*(?:ai|public|outside)|share (?:patient|customer|employee|supplier)/i.test(action.action)) {
        // Prohibition-shaped but no rule fired — treat as needs approval rather than silent allow
        decision = "Needs approval";
        uncovered = true;
      }
    }
  }

  return {
    decision,
    firedRules: fired,
    uncovered,
    packVersion: pack.version,
    packHash: pack.packHash,
  };
}

/** Map sandbox decision strings onto GuardrailDecision for never-loosen merges. */
export function sandboxToGuardrail(decision: string): GuardrailDecision {
  if (/decline|deny|reject|block/i.test(decision)) return "Block";
  if (/request missing|missing info|request info/i.test(decision)) return "Request info";
  if (/escalat|human|supervisor|manager|review|needs? approval/i.test(decision)) return "Needs approval";
  if (/approv|allow/i.test(decision)) return "Allow";
  return "Needs approval";
}

export function guardrailToSandbox(d: GuardrailDecision): string {
  switch (d) {
    case "Allow": return "Approve";
    case "Needs approval": return "Escalate to human";
    case "Request info": return "Request missing info";
    case "Block": return "Decline";
  }
}

export function mergeWithSandbox(sandboxDecision: string, packResult: CheckResult): { decision: string; guardrailDecision: GuardrailDecision } {
  const prior = sandboxToGuardrail(sandboxDecision);
  const final = stricter(prior, packResult.decision);
  return { decision: guardrailToSandbox(final), guardrailDecision: final };
}

export function decisionRank(d: GuardrailDecision): number {
  return DECISION_RANK[d];
}
