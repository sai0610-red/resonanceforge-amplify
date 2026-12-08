import type { z } from "zod";

export interface Usage { inputTokens: number; outputTokens: number }
export interface LlmCall<T> { agent: AgentName; system: string; prompt: string; schema: z.ZodType<T>; maxOutputTokens?: number }
export interface LlmResult<T> { data: T; usage: Usage; latencyMs: number; modelId: string }
export type AgentName = "diagnostician" | "architect" | "pilot_planner" | "critic";

/** The one seam between the pipeline and a model. Bedrock in production, a scripted fake in tests. */
export interface LlmClient { generate<T>(call: LlmCall<T>): Promise<LlmResult<T>> }

export class LlmOutputError extends Error {
  constructor(public readonly agent: AgentName, message: string) { super(`${agent}: ${message}`); this.name = "LlmOutputError"; }
}

/** Pull the first JSON object out of a model reply (models sometimes wrap it in prose or fences). */
export function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("no JSON object in reply");
  return JSON.parse(body.slice(start, end + 1));
}

export function isThrottle(err: unknown): boolean {
  const e = err as { name?: string; statusCode?: number; message?: string } | undefined;
  return !!e && (e.name === "ThrottlingException" || e.statusCode === 429 || /throttl|too many requests|rate exceeded/i.test(e.message ?? ""));
}

/** Retry throttled calls with exponential backoff and jitter. */
export async function withBackoff<T>(fn: () => Promise<T>, opts: { retries?: number; baseMs?: number; sleep?: (ms: number) => Promise<void> } = {}): Promise<T> {
  const { retries = 4, baseMs = 500, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = opts;
  for (let attempt = 0; ; attempt++) {
    try { return await fn(); } catch (err) {
      if (attempt >= retries || !isThrottle(err)) throw err;
      await sleep(baseMs * 2 ** attempt + Math.floor(Math.random() * baseMs));
    }
  }
}
