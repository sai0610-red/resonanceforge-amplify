import { describe, expect, it } from "vitest";
import { runPipeline, InvalidAnswersError, type PipelineEvent } from "../src/lib/agents/pipeline";
import { FakeLlm } from "../src/lib/agents/fake";
import { withBackoff, extractJson, LlmOutputError } from "../src/lib/agents/llm";
import { NOVA_LITE_PRICES, priceTableFromEnv, costOf } from "../src/lib/agents/ledger";
import { chunkDocument } from "../src/lib/evidence/chunk";
import { MemoryRetriever } from "../src/lib/evidence/memoryRetriever";
import { createDemoLlm } from "../src/lib/demo/demoLlm";
import { DEMO_ANSWERS, DEMO_CONTEXT, DEMO_DOCUMENTS, DEMO_REPLIES } from "../src/lib/demo/redRiver";

const retriever = () => new MemoryRetriever(DEMO_DOCUMENTS.flatMap((d) => chunkDocument(d.name, d.text).map((c) => ({ ...c, id: `${d.name}#${c.ordinal}` }))));
const run = (over: Partial<Parameters<typeof runPipeline>[0]> = {}) =>
  runPipeline({ context: DEMO_CONTEXT, answers: DEMO_ANSWERS, retriever: retriever(), llm: createDemoLlm(), prices: NOVA_LITE_PRICES, ...over });

describe("pipeline", () => {
  it("runs four agents in order and emits step events", async () => {
    const events: PipelineEvent[] = [];
    const report = await run({ onEvent: (e) => events.push(e) });
    const done = events.filter((e) => e.type === "step" && e.status === "done").map((e) => (e as { step: string }).step);
    expect(done).toEqual(["rubric", "diagnostician", "architect", "pilot_planner", "critic"]);
    expect(report.ledger.map((l) => l.agent)).toEqual(["diagnostician", "architect", "pilot_planner", "critic"]);
    expect(report.scores).toMatchObject({ access: 5, adapt: 6, adopt: 4 });
    expect(report.verdict).toBe("Needs work");
  });

  it("scrubs the bogus E9 citation and records it in the ledger", async () => {
    const report = await run();
    expect(report.diagnosis.dimensions.access.citations).not.toContain("E9");
    expect(report.diagnosis.dimensions.access.citations.length).toBe(1);
    expect(report.totals.citationsDropped).toBe(1); // only the deliberate E9; every other demo citation resolves
  });

  it("every kept citation resolves to evidence the agent was shown", async () => {
    const report = await run();
    for (const c of report.diagnosis.dimensions.adopt.citations) expect(report.evidence.diagnostician[c].documentName).toMatch(/IT note/);
    for (const r of report.critique.risks) for (const c of r.citations) expect(report.evidence.critic[c]).toBeDefined();
  });

  it("keeps a supported claim check and pins claimedAnswer to the real answer", async () => {
    const report = await run();
    expect(report.diagnosis.claimChecks).toHaveLength(1);
    expect(report.diagnosis.claimChecks[0]).toMatchObject({ questionId: "adopt_human_in_loop", claimedAnswer: 2, evidenceSuggests: 3 });
  });

  it("drops claim checks with no valid citation, an unknown question, or no disagreement", async () => {
    const diag = JSON.parse(JSON.stringify(DEMO_REPLIES.diagnostician).replaceAll("{SOP}", "E1").replaceAll("{IT}", "E2"));
    diag.claimChecks = [
      { questionId: "adopt_human_in_loop", claimedAnswer: 2, evidenceSuggests: 3, explanation: "x", citations: ["E42"] },
      { questionId: "not_a_question", claimedAnswer: 2, evidenceSuggests: 3, explanation: "x", citations: ["E1"] },
      { questionId: "adopt_observability", claimedAnswer: 5, evidenceSuggests: 2, explanation: "x", citations: ["E1"] },
    ];
    const llm = createDemoLlm();
    const wrapped = new FakeLlm({ ...Object.fromEntries((["architect", "pilot_planner", "critic"] as const).map((a) => [a, (p: string) => (llm as unknown as { replies: Record<string, (p: string) => unknown> }).replies[a](p)])), diagnostician: diag });
    const report = await run({ llm: wrapped });
    expect(report.diagnosis.claimChecks).toEqual([]);
  });

  it("the critic can downgrade but not upgrade", async () => {
    const base = createDemoLlm() as unknown as { replies: Record<string, (p: string) => unknown> };
    const mk = (v: string) => new FakeLlm({ ...base.replies, critic: (p: string) => ({ ...(base.replies.critic(p) as object), recommendedVerdict: v }) });
    expect((await run({ llm: mk("Ready for pilot") })).verdict).toBe("Needs work");
    const down = await run({ llm: mk("Not ready") });
    expect(down.verdict).toBe("Not ready");
    expect(down.ruleVerdict).toBe("Needs work");
    expect(down.verdictReasons.at(-1)).toMatch(/Critic lowered/);
  });

  it("rejects incomplete answers before calling any model", async () => {
    const llm = createDemoLlm();
    await expect(run({ answers: { access_data_quality: 3 }, llm })).rejects.toBeInstanceOf(InvalidAnswersError);
    expect(llm.calls).toHaveLength(0);
  });

  it("propagates agent failures", async () => {
    const llm = new FakeLlm({}, { diagnostician: new LlmOutputError("diagnostician", "bad") });
    await expect(run({ llm })).rejects.toThrow(/diagnostician/);
  });

  it("never sends a prompt without the rubric scores and evidence block", async () => {
    const llm = createDemoLlm();
    await run({ llm });
    for (const c of llm.calls) { expect(c.prompt).toMatch(/Rubric scores/); expect(c.prompt).toMatch(/Customer documents/); }
  });

  it("works with no documents", async () => {
    const report = await run({ retriever: new MemoryRetriever([]) });
    expect(report.totals.citationsDropped).toBeGreaterThan(0);
    expect(report.diagnosis.claimChecks).toEqual([]);
  });
});

describe("llm helpers", () => {
  it("extracts JSON from fenced or chatty replies", () => {
    expect(extractJson('Sure!\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('prefix {"a":{"b":2}} suffix')).toEqual({ a: { b: 2 } });
    expect(() => extractJson("no json")).toThrow();
  });
  it("retries throttling with backoff, not other errors", async () => {
    let n = 0;
    const sleeps: number[] = [];
    const v = await withBackoff(async () => { if (++n < 3) throw Object.assign(new Error("Too many requests"), { name: "ThrottlingException" }); return "ok"; }, { sleep: async (ms) => { sleeps.push(ms); }, baseMs: 10 });
    expect(v).toBe("ok"); expect(sleeps).toHaveLength(2);
    let m = 0;
    await expect(withBackoff(async () => { m++; throw new Error("boom"); }, { sleep: async () => {} })).rejects.toThrow("boom");
    expect(m).toBe(1);
  });
  it("prices tokens and reads overrides", () => {
    expect(costOf({ inputTokens: 10000, outputTokens: 2000 }, NOVA_LITE_PRICES)).toBeCloseTo(0.00108, 8);
    expect(priceTableFromEnv({ RF_PRICE_INPUT_PER_1K: "0.001", RF_PRICE_OUTPUT_PER_1K: "bad" })).toEqual({ inputPer1k: 0.001, outputPer1k: NOVA_LITE_PRICES.outputPer1k });
  });
});
