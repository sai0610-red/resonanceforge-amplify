import "server-only";
import { createBedrockClient } from "../agents/bedrock";
import type { LlmClient } from "../agents/llm";
import { createDemoLlm } from "../demo/demoLlm";

/** RF_LLM=fake runs the scripted demo model (local dev, CI, previews without Bedrock). Anything else uses Bedrock. */
export function llmFromEnv(): LlmClient {
  return process.env.RF_LLM === "fake" ? createDemoLlm() : createBedrockClient();
}

export function dailyRunLimit(): number {
  const n = Number(process.env.RF_DAILY_RUNS_PER_WORKSPACE);
  return Number.isInteger(n) && n > 0 ? n : 5;
}
