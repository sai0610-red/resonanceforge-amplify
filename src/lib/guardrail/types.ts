/**
 * Guardrail Pack types: typed rules compiled from SOP text, evaluated by code.
 * Sample SOP companies and people are fictional.
 */

export type RuleType =
  | "amount_threshold"
  | "permission_limit"
  | "required_evidence"
  | "prohibition"
  | "segregation_of_duties";

export type GuardrailDecision = "Allow" | "Needs approval" | "Block" | "Request info";

export type ReviewStatus = "proposed" | "confirmed" | "edited" | "rejected";

export type ExtractedBy = "parser" | "model";

export type AmountKind = "value" | "difference";

export interface AmountThresholdParams {
  subject?: string;
  amountKind: AmountKind;
  limit: number;
  inclusive: boolean;
  approverRole?: string;
}

export interface PermissionLimitParams {
  role: string;
  action: string;
  limit: number;
  inclusive: boolean;
  amountKind: AmountKind;
}

export interface RequiredEvidenceParams {
  action: string;
  requiredItem: string;
  consequence: "hold" | "request";
}

export interface ProhibitionParams {
  forbiddenAction: string;
  object?: string;
  approverRole?: string;
}

export interface SegregationParams {
  action: string;
  secondRole?: string;
  differentPerson: boolean;
}

export type RuleParams =
  | AmountThresholdParams
  | PermissionLimitParams
  | RequiredEvidenceParams
  | ProhibitionParams
  | SegregationParams;

export interface CompiledRule {
  ruleKey: string;
  type: RuleType;
  params: RuleParams;
  effect: GuardrailDecision;
  sourceSentence: string;
  documentName: string;
  extractedBy: ExtractedBy;
  reviewStatus: ReviewStatus;
}

export interface NeedsReviewItem {
  sentence: string;
  documentName: string;
  reason: string;
}

export type StepLabel = "Can be automated" | "Needs a person" | "Never automate";

export interface StepMapEntry {
  step: string;
  documentName: string;
  label: StepLabel;
  ruleKeys: string[];
}

export interface ProposedAction {
  action: string;
  actorRole?: string;
  amount?: number;
  amountKind?: AmountKind;
  fields?: Record<string, string | boolean>;
  checkedByRole?: string;
  checkedBySamePerson?: boolean;
  daysSince?: number;
  proposedBy: "sandbox" | "pasted" | "careless" | "demo" | "test";
}

export interface FiredRule {
  ruleKey: string;
  type: RuleType;
  sourceSentence: string;
  documentName: string;
  explanation: string;
}

export interface CheckResult {
  decision: GuardrailDecision;
  firedRules: FiredRule[];
  uncovered: boolean;
  packVersion: number;
  packHash: string;
}

export interface GeneratedTest {
  ruleKey: string;
  name: string;
  action: ProposedAction;
  expected: GuardrailDecision;
  origin: "generated" | "manual";
}

export interface GuardrailPack {
  version: number;
  status: "draft" | "confirmed" | "superseded";
  sourceHash: string;
  packHash: string;
  rules: CompiledRule[];
  needsReview: NeedsReviewItem[];
  stepMap: StepMapEntry[];
  tests: GeneratedTest[];
}

export const DECISION_RANK: Record<GuardrailDecision, number> = {
  Allow: 0,
  "Needs approval": 1,
  "Request info": 2,
  Block: 3,
};

export function stricter(a: GuardrailDecision, b: GuardrailDecision): GuardrailDecision {
  return DECISION_RANK[a] >= DECISION_RANK[b] ? a : b;
}

/** Never loosen a prior decision with a pack result. */
export function neverLoosen(prior: GuardrailDecision, pack: GuardrailDecision): GuardrailDecision {
  return stricter(prior, pack);
}
