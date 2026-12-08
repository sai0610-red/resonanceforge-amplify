import { z } from "zod";

const cites = z.array(z.string()).max(8).default([]);

export const DiagnosisSchema = z.object({
  dimensions: z.object({
    access: z.object({ narrative: z.string().min(1).max(700), citations: cites }),
    adapt: z.object({ narrative: z.string().min(1).max(700), citations: cites }),
    adopt: z.object({ narrative: z.string().min(1).max(700), citations: cites }),
  }),
  /** Where a customer document disagrees with a self-reported answer. */
  claimChecks: z.array(z.object({
    questionId: z.string(),
    claimedAnswer: z.number().int().min(1).max(5),
    evidenceSuggests: z.number().int().min(1).max(5),
    explanation: z.string().max(400),
    citations: cites,
  })).max(6).default([]),
});
export type Diagnosis = z.infer<typeof DiagnosisSchema>;

export const ArchitectureSchema = z.object({
  summary: z.string().max(600),
  agents: z.array(z.object({
    name: z.string().max(60),
    responsibility: z.string().max(300),
    tools: z.array(z.string().max(80)).max(6),
    humanApproval: z.boolean(),
  })).min(1).max(6),
  dataFlows: z.array(z.string().max(200)).max(8),
  guardrails: z.array(z.string().max(200)).max(8),
  citations: cites,
});
export type Architecture = z.infer<typeof ArchitectureSchema>;

export const PilotCharterSchema = z.object({
  objective: z.string().max(300),
  scopeIn: z.array(z.string().max(160)).max(6),
  scopeOut: z.array(z.string().max(160)).max(6),
  successMetrics: z.array(z.object({ metric: z.string().max(120), howMeasured: z.string().max(200), target: z.string().max(80) })).min(1).max(5),
  weeks: z.array(z.object({ week: z.number().int().min(1).max(6), focus: z.string().max(200) })).min(3).max(6),
  raci: z.array(z.object({ role: z.string().max(60), responsibility: z.string().max(160) })).max(6),
  killCriteria: z.array(z.string().max(200)).min(1).max(5),
  citations: cites,
});
export type PilotCharter = z.infer<typeof PilotCharterSchema>;

export const CritiqueSchema = z.object({
  risks: z.array(z.object({ risk: z.string().max(200), severity: z.enum(["high", "medium", "low"]), mitigation: z.string().max(240), citations: cites })).min(1).max(6),
  recommendedVerdict: z.enum(["Ready for pilot", "Needs work", "Not ready"]),
  verdictRationale: z.string().max(500),
});
export type Critique = z.infer<typeof CritiqueSchema>;
