import { z } from "zod";
import { QUESTIONS } from "@/lib/rubric";

const shortText = (max: number) => z.coerce.string().trim().max(max);

/** Loose model output for the doc-first auto-audit. Entries are cleaned in normalizeAutoAudit. */
export const AutoAuditModelSchema = z.object({
  answers: z.union([
    z.array(z.object({ id: z.string(), answer: z.union([z.number(), z.string()]), reason: z.string().optional(), evidence: z.string().optional() }).passthrough()),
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

/** Turn loose model output into exactly 15 answers. Missing or invalid answers get a cautious default of 2. */
export function normalizeAutoAudit(raw: AutoAuditModel): AutoAuditAnswer[] {
  const found = new Map<string, { answer: number; reason: string }>();
  const entries: { id: string; answer: unknown; reason?: unknown; evidence?: unknown }[] = Array.isArray(raw.answers)
    ? raw.answers.map((a) => ({ id: a.id, answer: a.answer, reason: a.reason, evidence: a.evidence }))
    : Object.entries(raw.answers).map(([id, v]) => (v && typeof v === "object" ? { id, ...(v as object) } as { id: string; answer: unknown } : { id, answer: v }));
  for (const e of entries) {
    const id = String(e.id ?? "").trim();
    if (!QUESTION_IDS.has(id)) continue;
    const n = typeof e.answer === "number" ? e.answer : Number.parseInt(String(e.answer ?? ""), 10);
    if (!Number.isInteger(n) || n < 1 || n > 5) continue;
    const reason = String(e.reason ?? e.evidence ?? "").trim().slice(0, 280);
    found.set(id, { answer: n, reason });
  }
  return QUESTIONS.map((q) => {
    const f = found.get(q.id);
    if (!f) return { id: q.id, answer: 2, reason: "Your documents do not say, so a cautious answer was filled in. Please check it.", fromDocument: false };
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
