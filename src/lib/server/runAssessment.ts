import { runPipeline, InvalidAnswersError, type EvidenceRetriever, type PipelineEvent, type Report } from "../agents/pipeline";
import type { LlmClient } from "../agents/llm";
import type { PriceTable } from "../agents/ledger";

export interface StoredAssessment {
  id: string; orgId: string; orgName: string; workflowName: string; workflowDescription: string; systems: string[]; answers: unknown; status: string; updatedAt?: string | null;
}

/** Everything the run needs from the database, behind a port so tests use an in-memory store. */
export interface AssessmentStore {
  getAssessment(id: string): Promise<StoredAssessment | null>;
  runsSince(orgId: string, since: Date): Promise<number>;
  startRun(a: StoredAssessment): Promise<string>;
  finishRun(runId: string, a: StoredAssessment, report: Report): Promise<void>;
  failRun(runId: string, a: StoredAssessment, message: string): Promise<void>;
  retriever(a: StoredAssessment): EvidenceRetriever;
}

export type RunOutcome =
  | { kind: "not_found" }
  | { kind: "busy" }
  | { kind: "quota"; limit: number }
  | { kind: "invalid"; missing: string[]; invalid: string[] }
  | { kind: "ok"; report: Report }
  | { kind: "failed"; message: string };

export interface RunDeps { store: AssessmentStore; llm: LlmClient; prices: PriceTable; dailyLimit: number; now?: () => Date; onEvent?: (e: PipelineEvent) => void }

/** Load, check quota, run the four agents, persist. Errors come back as outcomes, never as thrown 500s. */
export async function runAssessment(id: string, deps: RunDeps): Promise<RunOutcome> {
  const a = await deps.store.getAssessment(id);
  if (!a) return { kind: "not_found" };
  const now = deps.now?.() ?? new Date();
  if (a.status === "running" && !isStaleRun(a.updatedAt, now)) return { kind: "busy" };
  const used = await deps.store.runsSince(a.orgId, new Date(now.getTime() - 24 * 3600 * 1000));
  if (used >= deps.dailyLimit) return { kind: "quota", limit: deps.dailyLimit };

  const runId = await deps.store.startRun(a);
  try {
    const report = await runPipeline({
      context: { orgName: a.orgName, workflowName: a.workflowName, workflowDescription: a.workflowDescription, systems: a.systems },
      answers: a.answers, retriever: deps.store.retriever(a), llm: deps.llm, prices: deps.prices, onEvent: deps.onEvent,
    });
    await deps.store.finishRun(runId, a, report);
    return { kind: "ok", report };
  } catch (err) {
    if (err instanceof InvalidAnswersError) {
      await deps.store.failRun(runId, a, "incomplete answers");
      return { kind: "invalid", missing: err.missing, invalid: err.invalid };
    }
    const message = publicMessage(err);
    await deps.store.failRun(runId, a, message);
    return { kind: "failed", message };
  }
}

/**
 * A run can only last as long as the 60 s function limit, so an assessment still marked
 * "running" after this long was cut off (function timeout, expired sign-in during the run)
 * and may be started again instead of staying locked.
 */
export const STALE_RUN_MS = 90_000;
export function isStaleRun(updatedAt: string | null | undefined, now: Date): boolean {
  if (!updatedAt) return false;
  const t = Date.parse(updatedAt);
  return Number.isFinite(t) && now.getTime() - t > STALE_RUN_MS;
}

/** A message safe to show a user: no stack traces, no AWS request ids, no prompt text. */
export function publicMessage(err: unknown): string {
  const e = err as { name?: string; message?: string };
  if (e?.name === "ThrottlingException" || /throttl/i.test(e?.message ?? "")) return "The model is busy right now. Try again in a minute.";
  if (e?.name === "AccessDeniedException" || /not authorized|access denied/i.test(e?.message ?? "")) return "The app is not allowed to call the model. Check the Bedrock integration.";
  if (e?.name === "LlmOutputError") return "An agent returned an unusable answer twice. Try the run again.";
  return "The run failed. Try again; if it keeps failing, check the app logs.";
}
