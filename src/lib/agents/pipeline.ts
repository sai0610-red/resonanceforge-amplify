import { labelEvidence, scrubInlineCitations, validateCitations } from "../evidence/citations";
import type { EvidenceChunk } from "../evidence/chunk";
import { QUESTION_BY_ID, validateAnswers, type Answers } from "../rubric/questions";
import { topGaps, type Gap, type Scores } from "../rubric/score";
import { applyCriticDowngrade, decideVerdict, type Verdict } from "../rubric/verdict";
import { planGapToGo, type GapToGoPlan } from "../rubric/gapToGo";
import { costOf, totals, type LedgerEntry, type PriceTable } from "./ledger";
import type { AgentName, LlmClient } from "./llm";
import { answersBlock, contextBlock, ARCHITECT_SYSTEM, CRITIC_SYSTEM, DIAGNOSTICIAN_SYSTEM, PILOT_PLANNER_SYSTEM, type WorkflowContext } from "./prompts";
import { ArchitectureSchema, CritiqueSchema, DiagnosisSchema, PilotCharterSchema, type Architecture, type Critique, type Diagnosis, type PilotCharter } from "./schemas";

export interface EvidenceRetriever { search(query: string, k: number): Promise<EvidenceChunk[]> }

export type PipelineEvent =
  | { type: "step"; step: "rubric" | AgentName; status: "started" | "done"; detail?: string }
  | { type: "error"; message: string };

export interface Report {
  version: 1;
  context: WorkflowContext;
  scores: Scores;
  gaps: Gap[];
  ruleVerdict: Verdict;
  verdict: Verdict;
  verdictReasons: string[];
  gapToGo: GapToGoPlan;
  diagnosis: Diagnosis;
  architecture: Architecture;
  pilotCharter: PilotCharter;
  critique: Critique;
  /** Evidence each agent was shown, keyed by label, so a reader can open every citation. */
  evidence: Record<AgentName, Record<string, { documentName: string; ordinal: number; text: string }>>;
  ledger: LedgerEntry[];
  totals: ReturnType<typeof totals>;
}

export interface PipelineInput {
  context: WorkflowContext;
  answers: unknown;
  retriever: EvidenceRetriever;
  llm: LlmClient;
  prices: PriceTable;
  onEvent?: (e: PipelineEvent) => void;
}

export class InvalidAnswersError extends Error {
  constructor(public readonly missing: string[], public readonly invalid: string[]) { super(`Answers incomplete: missing ${missing.length}, invalid ${invalid.length}`); this.name = "InvalidAnswersError"; }
}

const EVIDENCE_K = 6;

export async function runPipeline(input: PipelineInput): Promise<Report> {
  const emit = input.onEvent ?? (() => {});
  const v = validateAnswers(input.answers);
  if (!v.ok) throw new InvalidAnswersError(v.missing, v.invalid);
  const answers: Answers = v.answers;
  const ctx = input.context;

  emit({ type: "step", step: "rubric", status: "started" });
  const rule = decideVerdict(answers);
  const gaps = topGaps(answers);
  const gapToGo = planGapToGo(answers);
  emit({ type: "step", step: "rubric", status: "done", detail: `${rule.verdict} · ACCESS ${rule.scores.access} ADAPT ${rule.scores.adapt} ADOPT ${rule.scores.adopt}` });

  const ledger: LedgerEntry[] = [];
  const evidence = {} as Report["evidence"];
  const header = `${contextBlock(ctx, rule.scores, rule.verdict, rule.reasons)}\n\nChecklist answers:\n${answersBlock(answers)}\n\nTop gaps: ${gaps.map((g) => g.label).join(", ")}`;

  async function agent<T>(name: AgentName, system: string, query: string, task: string, schema: import("zod").ZodType<T>, cited: (d: T) => string[][]) {
    emit({ type: "step", step: name, status: "started" });
    const chunks = await input.retriever.search(query, EVIDENCE_K);
    const { block, labels } = labelEvidence(chunks);
    evidence[name] = Object.fromEntries([...labels].map(([l, c]) => [l, { documentName: c.documentName, ordinal: c.ordinal, text: c.text }]));
    const res = await input.llm.generate({ agent: name, system, prompt: `${header}\n\nCustomer documents:\n${block}\n\nTask: ${task}`, schema });
    let dropped = 0;
    for (const list of cited(res.data)) {
      const { kept, dropped: d } = validateCitations(list, labels);
      dropped += d.length;
      list.splice(0, list.length, ...kept);
    }
    ledger.push({ agent: name, modelId: res.modelId, usage: res.usage, latencyMs: res.latencyMs, costUsd: costOf(res.usage, input.prices), citationsDropped: dropped });
    emit({ type: "step", step: name, status: "done", detail: dropped ? `${dropped} unsupported citation(s) removed` : undefined });
    return { data: res.data, labels };
  }

  const gapQuery = `${ctx.workflowName} ${ctx.workflowDescription} ${ctx.systems.join(" ")} ${gaps.map((g) => g.label).join(" ")}`;

  const diag = await agent("diagnostician", DIAGNOSTICIAN_SYSTEM, gapQuery, "Explain the three scores and run the claim check.", DiagnosisSchema,
    (d) => [d.dimensions.access.citations, d.dimensions.adapt.citations, d.dimensions.adopt.citations, ...d.claimChecks.map((c) => c.citations)]);
  // A claim check must name a real question, quote the real answer, and keep at least one valid citation.
  diag.data.claimChecks = diag.data.claimChecks
    .filter((c) => QUESTION_BY_ID.has(c.questionId) && c.citations.length > 0 && c.evidenceSuggests !== answers[c.questionId])
    .map((c) => ({ ...c, claimedAnswer: answers[c.questionId] }));
  for (const d of ["access", "adapt", "adopt"] as const) diag.data.dimensions[d].narrative = scrubInlineCitations(diag.data.dimensions[d].narrative, diag.labels).text;

  const arch = await agent("architect", ARCHITECT_SYSTEM, `${ctx.workflowName} ${ctx.systems.join(" ")} integration API approval`,
    `Design the agent system. Diagnosis summary: ${JSON.stringify(diag.data.dimensions)}`, ArchitectureSchema, (a) => [a.citations]);

  const plan = await agent("pilot_planner", PILOT_PLANNER_SYSTEM, `${ctx.workflowName} metrics owner training rollout`,
    `Write the 30-day pilot charter for this architecture: ${JSON.stringify({ summary: arch.data.summary, agents: arch.data.agents.map((a) => a.name) })}. Close these gaps first: ${gapToGo.moves.map((m) => m.label).join(", ") || "none"}.`,
    PilotCharterSchema, (p) => [p.citations]);

  const crit = await agent("critic", CRITIC_SYSTEM, `${ctx.workflowName} risk security failure outage compliance`,
    `Critique this plan: ${JSON.stringify({ architecture: arch.data.summary, guardrails: arch.data.guardrails, killCriteria: plan.data.killCriteria, claimChecks: diag.data.claimChecks })}`,
    CritiqueSchema, (c) => c.risks.map((r) => r.citations));

  const verdict = applyCriticDowngrade(rule.verdict, crit.data.recommendedVerdict);
  const verdictReasons = verdict === rule.verdict ? rule.reasons : [...rule.reasons, `Critic lowered the verdict: ${crit.data.verdictRationale}`];

  return {
    version: 1, context: ctx, scores: rule.scores, gaps, ruleVerdict: rule.verdict, verdict, verdictReasons, gapToGo,
    diagnosis: diag.data, architecture: arch.data, pilotCharter: plan.data, critique: crit.data,
    evidence, ledger, totals: totals(ledger),
  };
}
