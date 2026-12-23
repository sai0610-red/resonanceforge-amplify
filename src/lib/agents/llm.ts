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
  const slice = body.slice(start, end + 1);
  try { return JSON.parse(slice); } catch (e) {
    const repaired = repairJson(slice);
    if (repaired !== slice) return JSON.parse(repaired);
    throw e;
  }
}

/**
 * Repair bracket slips seen in live Nova Lite replies, scanning outside strings only:
 *  - an array of objects closed while its last object is still open:  [..] ]]  ->  [..] }]]
 *  - a root object closed before its last keys:  {...}] ,"k":v }]  ->  {...}],"k":v }
 */
export function repairJson(src: string): string {
  let out = "";
  const stack: string[] = [];
  let inStr = false, esc = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inStr) { out += ch; if (esc) esc = false; else if (ch === "\\") esc = true; else if (ch === '"') inStr = false; continue; }
    if (ch === '"') { inStr = true; out += ch; continue; }
    if (ch === "{" || ch === "[") stack.push(ch);
    else if (ch === "]") {
      // An array closed, then ", {" continues with another element: the "]" was premature, drop it.
      if (stack.at(-1) === "[" && /^\s*,\s*[{[]/.test(src.slice(i + 1))) continue;
      // "...[]}] , {" : the array (and maybe the root) closed before its last element; close the element, keep containers open.
      if (stack.at(-1) === "{" && /^\s*\}*\s*,\s*\{/.test(src.slice(i + 1))) { out += "}"; stack.pop(); continue; }
      while (stack.at(-1) === "{") { out += "}"; stack.pop(); } if (stack.at(-1) === "[") stack.pop(); }
    else if (ch === "}") {
      if (stack.length === 0) continue; // a stray extra closing brace
      // "}" while an array is open and another element follows ("...[] }] , { ..."): premature close, drop it.
      if (stack.at(-1) === "[" && /^\s*,\s*\{/.test(src.slice(i + 1))) continue;
      // A root object closed while more keys follow (...,"}] ,"recommendedVerdict":...}") was closed too early: drop it.
      if (stack.length === 1 && stack[0] === "{" && /^\s*,\s*"/.test(src.slice(i + 1))) continue;
      if (stack.at(-1) === "{") stack.pop();
    }
    out += ch;
  }
  return out;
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
