import { z } from "zod";
import { QUESTIONS } from "@/lib/rubric";

const shortText = (max: number) => z.coerce.string().trim().max(max);

/** Loose model output for the doc-first auto-audit. Entries are cleaned in normalizeAutoAudit. */
export const AutoAuditModelSchema = z.object({
  answers: z.union([
    z.array(z.object({ id: z.string(), answer: z.union([z.number(), z.string()]), reason: z.string().optional(), evidence: z.string().optional(), covered: z.unknown().optional() }).passthrough()),
    z.record(z.string(), z.unknown()),
  ]),
}).passthrough();
export type AutoAuditModel = z.infer<typeof AutoAuditModelSchema>;

export interface AutoAuditAnswer { id: string; answer: number; reason: string; fromDocument: boolean }

export const GUARDRAILS = ["auto_safe", "needs_human_approval", "blocked"] as const;
export type Guardrail = (typeof GUARDRAILS)[number];

export const SandboxModelSchema = z.object({
  decision: shortText(80),
  guardrail: z.string(),
  guardrailReason: shortText(400).optional().default(""),
  draftResponse: shortText(2500),
  citations: z.array(z.coerce.string()).optional().default([]),
}).passthrough();
export type SandboxModel = z.infer<typeof SandboxModelSchema>;

const artifact = z.object({ title: shortText(140).optional().default(""), markdown: z.coerce.string().trim().min(1).max(9000) }).passthrough();
export const FixKitModelSchema = z.object({
  sop: artifact,
  accessRequestEmail: artifact,
  pilotChecklist: artifact,
}).passthrough();
export type FixKitModel = z.infer<typeof FixKitModelSchema>;

export interface FixKitArtifact { key: "sop" | "accessRequestEmail" | "pilotChecklist"; title: string; markdown: string; filename: string }

const QUESTION_IDS = new Set(QUESTIONS.map((q) => q.id));

/**
 * The reason says the documents are silent on the topic, e.g. "Not covered by the documents",
 * "not mentioned in the documents", "the documents do not say". A concrete negative fact from a
 * document ("there is no API access", "we do not have dashboards", "no formal review exists") is
 * evidence, not silence, so it does not match.
 */
const SAYS_SILENT = /not covered|not (?:mentioned|stated|specified|addressed|discussed)(?: anywhere)? in (?:the |your |any )?(?:uploaded )?doc|no mention (?:of [^.]* )?in (?:the |your )?doc|(?:documents?|docs|sop|notes?) (?:do|does) not (?:say|mention|cover|address|discuss|specify)|nothing in (?:the |your )?doc|silent on|cannot be determined from|unclear from the documents/i;
/** The reason points at a document: a document name, "Document 2", a quote, or "says/states". */
const CITES_DOC = /document \d|\.(?:md|txt|pdf|png|jpe?g)\b|\bSOP\b|\bnote\b|["'\u201c\u2018]|\b(?:says|states|said)\b|according to/i;

function isFalse(v: unknown) { return v === false || (typeof v === "string" && /^(false|no|0)$/i.test(v.trim())); }
function isTrue(v: unknown) { return v === true || (typeof v === "string" && /^(true|yes|1)$/i.test(v.trim())); }

export const NOT_COVERED_REASON = "Your documents do not say, so a cautious answer of 2 was filled in. Please check it.";

/**
 * Turn loose model output into exactly 15 answers.
 * - A reason that says the documents are silent on the topic means not covered.
 * - Otherwise covered=false from the model is overridden when the reason cites a document or states
 *   evidence, because explicit negative evidence ("there is no API") is still evidence.
 * - Not covered, missing or invalid answers get a cautious default of 2 and fromDocument=false.
 */
export function normalizeAutoAudit(raw: AutoAuditModel): AutoAuditAnswer[] {
  const found = new Map<string, { answer: number; reason: string; covered: boolean }>();
  type Entry = { id: string; answer: unknown; reason?: unknown; evidence?: unknown; covered?: unknown };
  const entries: Entry[] = Array.isArray(raw.answers)
    ? raw.answers.map((a) => ({ id: a.id, answer: a.answer, reason: a.reason, evidence: a.evidence, covered: a.covered }))
    : Object.entries(raw.answers).map(([id, v]) => (v && typeof v === "object" ? { id, ...(v as object) } as Entry : { id, answer: v }));
  for (const e of entries) {
    const id = String(e.id ?? "").trim();
    if (!QUESTION_IDS.has(id)) continue;
    const n = typeof e.answer === "number" ? e.answer : Number.parseInt(String(e.answer ?? ""), 10);
    const reason = String(e.reason ?? e.evidence ?? "").trim().slice(0, 280);
    const valid = Number.isInteger(n) && n >= 1 && n <= 5;
    const silent = SAYS_SILENT.test(reason);
    const covered = valid && !silent && (!isFalse(e.covered) || isTrue(e.covered) || (reason.length > 0 && (CITES_DOC.test(reason) || /\b(no|not|none|without|missing|lack)\b/i.test(reason))));
    found.set(id, { answer: n, reason, covered });
  }
  return QUESTIONS.map((q) => {
    const f = found.get(q.id);
    if (!f || !f.covered) return { id: q.id, answer: 2, reason: NOT_COVERED_REASON, fromDocument: false };
    return { id: q.id, answer: f.answer, reason: f.reason || "Based on your documents.", fromDocument: true };
  });
}

export function normalizeGuardrail(g: string): Guardrail {
  const s = g.toLowerCase().replace(/[\s-]+/g, "_");
  if (s.includes("block")) return "blocked";
  if (s.includes("auto") || s.includes("safe")) return "auto_safe";
  return "needs_human_approval";
}

/**
 * Code-owned guardrail: the model can make a result stricter, never looser.
 * If the assessment is not "Ready for pilot", nothing is auto-safe.
 */
export function enforceGuardrail(model: Guardrail, verdict: string): { guardrail: Guardrail; note: string | null } {
  if (verdict !== "Ready for pilot" && model === "auto_safe") {
    return { guardrail: "needs_human_approval", note: `The assessment verdict is "${verdict}", so every action needs a person to approve it until the gaps are fixed.` };
  }
  return { guardrail: model, note: null };
}

export const GUARDRAIL_LABEL: Record<Guardrail, string> = {
  auto_safe: "Auto-safe",
  needs_human_approval: "Needs human approval",
  blocked: "Blocked",
};
