import { describe, expect, it } from "vitest";
import { runPipeline } from "../src/lib/agents/pipeline";
import { NOVA_LITE_PRICES } from "../src/lib/agents/ledger";
import { createDemoLlm } from "../src/lib/demo/demoLlm";
import { DEMO_TEMPLATES, demoTemplate } from "../src/lib/demo/templates";
import { chunkDocument } from "../src/lib/evidence/chunk";
import { MemoryRetriever } from "../src/lib/evidence/memoryRetriever";
import { decideVerdict, planGapToGo } from "../src/lib/rubric";

async function run(id: string) {
  const t = demoTemplate(id);
  const chunks = t.documents.flatMap((d) => chunkDocument(d.name, d.text).map((c) => ({ ...c, id: `${d.name}#${c.ordinal}` })));
  return runPipeline({ context: t.context, answers: t.answers, retriever: new MemoryRetriever(chunks), llm: createDemoLlm(t), prices: NOVA_LITE_PRICES });
}

describe("demo templates", () => {
  it("offers three fictional industry templates", () => {
    expect(DEMO_TEMPLATES.map((t) => t.id)).toEqual(["manufacturing", "logistics", "healthcare"]);
    for (const t of DEMO_TEMPLATES) expect(t.context.orgName).toMatch(/fictional/);
    expect(demoTemplate("nope").id).toBe("manufacturing");
  });
  it.each(DEMO_TEMPLATES.map((t) => t.id))("%s: scores match the rubric and citations resolve to its own documents", async (id) => {
    const r = await run(id);
    const rule = decideVerdict(demoTemplate(id).answers);
    expect(r.ruleVerdict).toBe(rule.verdict);
    expect(r.scores).toEqual(rule.scores);
    expect(r.gapToGo).toEqual(planGapToGo(demoTemplate(id).answers));
    const names = new Set(demoTemplate(id).documents.map((d) => d.name));
    const cited = Object.values(r.evidence).flatMap((m) => Object.values(m));
    expect(cited.length).toBeGreaterThan(0);
    for (const c of cited) expect(names.has(c.documentName)).toBe(true);
    expect(r.totals.citationsDropped).toBe(id === "manufacturing" ? 1 : id === "healthcare" ? 2 : 0);
    expect(r.totals.costUsd).toBeGreaterThanOrEqual(0);
  });
  it("claim checks are kept for each template", async () => {
    for (const id of DEMO_TEMPLATES.map((t) => t.id)) expect((await run(id)).diagnosis.claimChecks.length).toBeGreaterThan(0);
  });
});
