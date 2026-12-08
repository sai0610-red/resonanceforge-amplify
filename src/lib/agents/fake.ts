import type { AgentName, LlmCall, LlmClient, LlmResult } from "./llm";

/**
 * A scripted model for tests, CI and the offline demo. Each agent returns a fixed reply (or a
 * function of the prompt), and every call is recorded so tests can inspect the prompts.
 */
export class FakeLlm implements LlmClient {
  readonly calls: { agent: AgentName; prompt: string }[] = [];
  constructor(readonly replies: Partial<Record<AgentName, unknown | ((prompt: string) => unknown)>>, private readonly fail?: Partial<Record<AgentName, Error>>) {}
  async generate<T>(call: LlmCall<T>): Promise<LlmResult<T>> {
    this.calls.push({ agent: call.agent, prompt: call.prompt });
    const f = this.fail?.[call.agent];
    if (f) throw f;
    const r = this.replies[call.agent];
    const raw = typeof r === "function" ? (r as (p: string) => unknown)(call.prompt) : r;
    const data = call.schema.parse(raw);
    return { data, usage: { inputTokens: Math.ceil(call.prompt.length / 4), outputTokens: Math.ceil(JSON.stringify(raw).length / 4) }, latencyMs: 0, modelId: "fake" };
  }
}
