import type { AgentName, Usage } from "./llm";

/** USD per 1,000 tokens. Defaults are Amazon Nova Lite on-demand list prices in us-east-1; override per deployment. */
export interface PriceTable { inputPer1k: number; outputPer1k: number }
export const NOVA_LITE_PRICES: PriceTable = { inputPer1k: 0.00006, outputPer1k: 0.00024 };

export function priceTableFromEnv(env: Record<string, string | undefined> = process.env): PriceTable {
  const i = Number(env.RF_PRICE_INPUT_PER_1K);
  const o = Number(env.RF_PRICE_OUTPUT_PER_1K);
  return { inputPer1k: Number.isFinite(i) && i > 0 ? i : NOVA_LITE_PRICES.inputPer1k, outputPer1k: Number.isFinite(o) && o > 0 ? o : NOVA_LITE_PRICES.outputPer1k };
}

export interface LedgerEntry { agent: AgentName; modelId: string; usage: Usage; latencyMs: number; costUsd: number; citationsDropped: number }

export function costOf(usage: Usage, p: PriceTable): number {
  return (usage.inputTokens / 1000) * p.inputPer1k + (usage.outputTokens / 1000) * p.outputPer1k;
}

export function totals(entries: readonly LedgerEntry[]) {
  return entries.reduce(
    (t, e) => ({ inputTokens: t.inputTokens + e.usage.inputTokens, outputTokens: t.outputTokens + e.usage.outputTokens, latencyMs: t.latencyMs + e.latencyMs, costUsd: t.costUsd + e.costUsd, citationsDropped: t.citationsDropped + e.citationsDropped }),
    { inputTokens: 0, outputTokens: 0, latencyMs: 0, costUsd: 0, citationsDropped: 0 },
  );
}
