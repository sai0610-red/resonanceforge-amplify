import "server-only";
import { createAmazonBedrock } from "@ai-sdk/amazon-bedrock";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import { generateText } from "ai";
import { extractJson, LlmOutputError, withBackoff, type LlmCall, type LlmClient, type LlmResult } from "./llm";

/**
 * Bedrock through the Amplify Gen 3 "bedrock" integration: BEDROCK_REGION and BEDROCK_MODEL_ID are
 * injected by Amplify; credentials come from the environment's execution role (no keys in code).
 */
export function createBedrockClient(): LlmClient {
  const modelId = process.env.BEDROCK_MODEL_ID ?? process.env.AI_MODEL_ID;
  if (!modelId) throw new Error("No Bedrock model configured: connect the bedrock integration with --arn, or set AI_MODEL_ID.");
  const bedrock = createAmazonBedrock({ region: process.env.BEDROCK_REGION, credentialProvider: fromNodeProviderChain() });
  const model = bedrock(modelId);

  return {
    async generate<T>(call: LlmCall<T>): Promise<LlmResult<T>> {
      const started = Date.now();
      let usage = { inputTokens: 0, outputTokens: 0 };
      let lastError = "";
      // One repair attempt: if the reply is not valid JSON for the schema, say why and ask again.
      for (let attempt = 0; attempt < 2; attempt++) {
        const prompt = attempt === 0 ? call.prompt : `${call.prompt}\n\nYour previous reply was rejected: ${lastError}. Reply with only the JSON object.`;
        const res = await withBackoff(() => generateText({ model, instructions: call.system, prompt, temperature: 0.2, maxOutputTokens: call.maxOutputTokens ?? 1600 }));
        usage = { inputTokens: usage.inputTokens + (res.usage.inputTokens ?? 0), outputTokens: usage.outputTokens + (res.usage.outputTokens ?? 0) };
        try {
          const parsed = call.schema.safeParse(extractJson(res.text));
          if (parsed.success) return { data: parsed.data, usage, latencyMs: Date.now() - started, modelId };
          lastError = parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
        } catch (e) { lastError = (e as Error).message; }
      }
      throw new LlmOutputError(call.agent, `invalid JSON after repair: ${lastError}`);
    },
  };
}
