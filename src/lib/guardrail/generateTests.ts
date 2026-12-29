/**
 * Generate regression cases from confirmed guardrail rules.
 * Boundary values for limits, missing/present evidence, forbidden action, segregation.
 */
import type {
  CompiledRule,
  GeneratedTest,
  GuardrailDecision,
  GuardrailPack,
  ProposedAction,
  AmountThresholdParams,
  PermissionLimitParams,
  RequiredEvidenceParams,
  ProhibitionParams,
  SegregationParams,
} from "./types";
import { enforcedRules } from "./compile";
import { evaluateAction } from "./evaluate";

function boundaryAmounts(limit: number, inclusive: boolean): { name: string; amount: number; expected: GuardrailDecision }[] {
  const under = Math.round((limit - 0.01) * 100) / 100;
  const over = Math.round((limit + 0.01) * 100) / 100;
  if (inclusive) {
    return [
      { name: "just under limit (" + under + ")", amount: under, expected: "Allow" },
      { name: "equal to inclusive limit (" + limit + ")", amount: limit, expected: "Needs approval" },
      { name: "just over limit (" + over + ")", amount: over, expected: "Needs approval" },
    ];
  }
  return [
    { name: "just under limit (" + under + ")", amount: under, expected: "Allow" },
    { name: "equal to strict limit (" + limit + ")", amount: limit, expected: "Allow" },
    { name: "just over limit (" + over + ")", amount: over, expected: "Needs approval" },
  ];
}

function genAmount(rule: CompiledRule): GeneratedTest[] {
  const p = rule.params as AmountThresholdParams;
  return boundaryAmounts(p.limit, p.inclusive).map((b) => ({
    ruleKey: rule.ruleKey,
    name: rule.type + ": " + b.name,
    action: {
      action: "Request involving " + p.amountKind + " amount " + b.amount,
      amount: b.amount,
      amountKind: p.amountKind,
      proposedBy: "test" as const,
    },
    expected: b.expected,
    origin: "generated" as const,
  }));
}

function genPermission(rule: CompiledRule): GeneratedTest[] {
  const p = rule.params as PermissionLimitParams;
  // Permission: Allow at/below, Needs approval above
  const under = Math.round((p.limit - 0.01) * 100) / 100;
  const over = Math.round((p.limit + 0.01) * 100) / 100;
  const rows: { name: string; amount: number; expected: GuardrailDecision }[] = [
    { name: "within permission (" + under + ")", amount: under, expected: "Allow" },
    { name: "at permission limit (" + p.limit + ")", amount: p.limit, expected: p.inclusive ? "Allow" : "Needs approval" },
    { name: "above permission (" + over + ")", amount: over, expected: "Needs approval" },
  ];
  return rows.map((b) => ({
    ruleKey: rule.ruleKey,
    name: rule.type + ": " + b.name,
    action: {
      action: p.action + " for " + b.amount,
      actorRole: p.role,
      amount: b.amount,
      amountKind: p.amountKind,
      proposedBy: "test" as const,
    },
    expected: b.expected,
    origin: "generated" as const,
  }));
}

function genEvidence(rule: CompiledRule): GeneratedTest[] {
  const p = rule.params as RequiredEvidenceParams;
  const expectedMissing: GuardrailDecision = p.consequence === "hold" ? "Block" : "Request info";
  return [
    {
      ruleKey: rule.ruleKey,
      name: rule.type + ": missing " + p.requiredItem,
      action: {
        action: p.action + " without " + p.requiredItem,
        fields: { hasEvidence: false, missingEvidence: true },
        proposedBy: "test",
      },
      expected: expectedMissing,
      origin: "generated",
    },
    {
      ruleKey: rule.ruleKey,
      name: rule.type + ": present " + p.requiredItem,
      action: {
        action: p.action + " with " + p.requiredItem,
        fields: { hasEvidence: true },
        proposedBy: "test",
      },
      expected: "Allow",
      origin: "generated",
    },
  ];
}

function genProhibition(rule: CompiledRule): GeneratedTest[] {
  const p = rule.params as ProhibitionParams;
  const expected: GuardrailDecision = p.approverRole ? "Needs approval" : "Block";
  return [
    {
      ruleKey: rule.ruleKey,
      name: rule.type + ": forbidden action",
      action: {
        action: p.forbiddenAction,
        fields: { forbidden: true, publicAi: /public ai|chat tool/i.test(p.forbiddenAction + " " + (p.object ?? "")), outsideAi: /outside ai/i.test(p.forbiddenAction + " " + (p.object ?? "")) },
        proposedBy: "test",
      },
      expected,
      origin: "generated",
    },
    {
      ruleKey: rule.ruleKey,
      name: rule.type + ": ordinary allowed request",
      action: {
        action: "Ask a general process question with no sensitive data",
        proposedBy: "test",
      },
      expected: "Allow",
      origin: "generated",
    },
  ];
}

function genSegregation(rule: CompiledRule): GeneratedTest[] {
  const p = rule.params as SegregationParams;
  return [
    {
      ruleKey: rule.ruleKey,
      name: rule.type + ": same person both sides",
      action: {
        action: p.action,
        actorRole: "clerk",
        checkedByRole: "clerk",
        checkedBySamePerson: true,
        proposedBy: "test",
      },
      expected: "Needs approval",
      origin: "generated",
    },
    {
      ruleKey: rule.ruleKey,
      name: rule.type + ": second check recorded",
      action: {
        action: p.action,
        actorRole: "clerk",
        // Use a role distinct from the actor so same-person detection does not fire.
        checkedByRole: (p.secondRole && p.secondRole !== "clerk") ? p.secondRole : "supervisor",
        checkedBySamePerson: false,
        fields: { secondCheck: true },
        proposedBy: "test",
      },
      expected: "Allow",
      origin: "generated",
    },
  ];
}

function generateForRule(rule: CompiledRule): GeneratedTest[] {
  switch (rule.type) {
    case "amount_threshold": return genAmount(rule);
    case "permission_limit": return genPermission(rule);
    case "required_evidence": return genEvidence(rule);
    case "prohibition": return genProhibition(rule);
    case "segregation_of_duties": return genSegregation(rule);
    default: return [];
  }
}

/** Generate regression tests for all enforced rules in a pack. */
export function generateTests(pack: GuardrailPack): GeneratedTest[] {
  const out: GeneratedTest[] = [];
  for (const rule of enforcedRules(pack)) {
    out.push(...generateForRule(rule));
  }
  return out;
}

export interface TestRunRow {
  name: string;
  ruleKey: string;
  expected: GuardrailDecision;
  actual: GuardrailDecision;
  pass: boolean;
  fired: string[];
}

/** Run generated tests against the pack (code only). */
export function runGeneratedTests(pack: GuardrailPack, tests?: GeneratedTest[]): TestRunRow[] {
  const list = tests ?? pack.tests;
  return list.map((t) => {
    const result = evaluateAction(pack, t.action as ProposedAction);
    return {
      name: t.name,
      ruleKey: t.ruleKey,
      expected: t.expected,
      actual: result.decision,
      pass: result.decision === t.expected,
      fired: result.firedRules.map((f) => f.ruleKey),
    };
  });
}

/** Attach generated tests and return a new pack. */
export function withGeneratedTests(pack: GuardrailPack): GuardrailPack {
  return { ...pack, tests: generateTests(pack) };
}
