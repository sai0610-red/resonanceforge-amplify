import "server-only";
import { createAmazonBedrock } from "@ai-sdk/amazon-bedrock";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import { generateText } from "ai";
import type { z } from "zod";
import { extractJson, withBackoff, type Usage } from "@/lib/agents/llm";

export interface AssistResult<T> { data: T; usage: Usage; latencyMs: number; modelId: string }

/** One Nova Lite call that must return JSON matching the schema, with one retry that explains the rejection. */
export async function callAssistModel<T>(opts: { system: string; prompt: string; schema: z.ZodType<T>; maxOutputTokens?: number }): Promise<AssistResult<T>> {
  if (process.env.RF_LLM === "fake") throw new Error("AI assists need the Bedrock model; RF_LLM=fake is set.");
  const modelId = process.env.BEDROCK_MODEL_ID ?? process.env.AI_MODEL_ID;
  if (!modelId) throw new Error("No Bedrock model configured.");
  const bedrock = createAmazonBedrock({ region: process.env.BEDROCK_REGION, credentialProvider: fromNodeProviderChain() });
  const model = bedrock(modelId);
  const started = Date.now();
  const usage = { inputTokens: 0, outputTokens: 0 };
  let lastError = "";
  for (let attempt = 0; attempt < 2; attempt++) {
    const prompt = attempt === 0 ? opts.prompt : `${opts.prompt}\n\nYour previous reply was rejected: ${lastError}. Reply with only the JSON object.`;
    const res = await withBackoff(() => generateText({ model, instructions: opts.system, prompt, temperature: 0.2, maxOutputTokens: opts.maxOutputTokens ?? 2200 }));
    usage.inputTokens += res.usage.inputTokens ?? 0;
    usage.outputTokens += res.usage.outputTokens ?? 0;
    try {
      const parsed = opts.schema.safeParse(extractJson(res.text));
      if (parsed.success) return { data: parsed.data, usage, latencyMs: Date.now() - started, modelId };
      lastError = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    } catch (e) { lastError = (e as Error).message; }
  }
  const err = new Error(`The model reply could not be read (${lastError}).`);
  err.name = "AssistOutputError";
  throw err;
}
