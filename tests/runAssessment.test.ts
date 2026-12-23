import { describe, expect, it } from "vitest";
import { runAssessment, publicMessage, type AssessmentStore, type StoredAssessment } from "../src/lib/server/runAssessment";
import { NOVA_LITE_PRICES } from "../src/lib/agents/ledger";
import { FakeLlm } from "../src/lib/agents/fake";
import { createDemoLlm } from "../src/lib/demo/demoLlm";
import { DEMO_ANSWERS, DEMO_CONTEXT, DEMO_DOCUMENTS } from "../src/lib/demo/redRiver";
import { chunkDocument } from "../src/lib/evidence/chunk";
import { MemoryRetriever } from "../src/lib/evidence/memoryRetriever";
import { checkDocuments, chunkRows } from "../src/lib/evidence/upload";
import type { Report } from "../src/lib/agents/pipeline";

function memoryStore(a: StoredAssessment | null, runsUsed = 0) {
  const log: string[] = [];
  let saved: Report | null = null;
  const store: AssessmentStore = {
    async getAssessment(id) { return a && a.id === id ? a : null; },
    async runsSince() { return runsUsed; },
    async startRun() { log.push("start"); return "run-1"; },
    async finishRun(_r, _a, report) { log.push("finish"); saved = report; },
    async failRun(_r, _a, m) { log.push(`fail:${m}`); },
    retriever() { return new MemoryRetriever(DEMO_DOCUMENTS.flatMap((d) => chunkDocument(d.name, d.text).map((c) => ({ ...c, id: `${d.name}#${c.ordinal}` })))); },
  };
  return { store, log, saved: () => saved };
}
const asm = (over: Partial<StoredAssessment> = {}): StoredAssessment => ({
  id: "a1", orgId: "o1", orgName: DEMO_CONTEXT.orgName, workflowName: DEMO_CONTEXT.workflowName, workflowDescription: DEMO_CONTEXT.workflowDescription,
  systems: DEMO_CONTEXT.systems, answers: DEMO_ANSWERS, status: "draft", ...over,
});
const deps = (store: AssessmentStore, llm = createDemoLlm()) => ({ store, llm, prices: NOVA_LITE_PRICES, dailyLimit: 5 });

describe("runAssessment", () => {
  it("runs and persists a report", async () => {
    const m = memoryStore(asm());
    const out = await runAssessment("a1", deps(m.store));
    expect(out.kind).toBe("ok");
    expect(m.log).toEqual(["start", "finish"]);
    expect(m.saved()?.verdict).toBe("Needs work");
  });
  it("hides other tenants' assessments as not found", async () => {
    expect((await runAssessment("other", deps(memoryStore(asm()).store))).kind).toBe("not_found");
  });
  it("refuses a run already in progress", async () => {
    expect((await runAssessment("a1", deps(memoryStore(asm({ status: "running" })).store))).kind).toBe("busy");
  });
  it("keeps refusing a run that started less than 90 s ago", async () => {
    const now = new Date("2026-12-23T05:33:30Z");
    const m = memoryStore(asm({ status: "running", updatedAt: "2026-12-23T05:33:02Z" }));
    expect((await runAssessment("a1", { ...deps(m.store), now: () => now })).kind).toBe("busy");
  });
  it("takes over a run left 'running' for more than 90 s", async () => {
    const now = new Date("2026-12-23T05:35:00Z");
    const m = memoryStore(asm({ status: "running", updatedAt: "2026-12-23T05:33:02Z" }));
    expect((await runAssessment("a1", { ...deps(m.store), now: () => now })).kind).toBe("ok");
    expect(m.log).toEqual(["start", "finish"]);
  });
  it("enforces the daily quota before any model call", async () => {
    const llm = createDemoLlm();
    const m = memoryStore(asm(), 5);
    expect(await runAssessment("a1", deps(m.store, llm))).toEqual({ kind: "quota", limit: 5 });
    expect(llm.calls).toHaveLength(0);
    expect(m.log).toEqual([]);
  });
  it("reports incomplete answers", async () => {
    const m = memoryStore(asm({ answers: { access_data_quality: 2 } }));
    const out = await runAssessment("a1", deps(m.store));
    expect(out.kind).toBe("invalid");
    expect(m.log).toEqual(["start", "fail:incomplete answers"]);
  });
  it("turns model failures into safe messages and marks the run failed", async () => {
    const m = memoryStore(asm());
    const err = Object.assign(new Error("Rate exceeded for arn:aws:bedrock:us-east-1:123456789012:..."), { name: "ThrottlingException" });
    const out = await runAssessment("a1", deps(m.store, new FakeLlm({}, { diagnostician: err })));
    expect(out).toEqual({ kind: "failed", message: "The model is busy right now. Try again in a minute." });
    expect(m.log.at(-1)).toMatch(/^fail:/);
    expect(JSON.stringify(out)).not.toMatch(/arn:aws/);
  });
  it("maps access errors and unknown errors without leaking details", () => {
    expect(publicMessage(Object.assign(new Error("x"), { name: "AccessDeniedException" }))).toMatch(/Bedrock integration/);
    expect(publicMessage(new Error("secret stack"))).not.toMatch(/secret/);
  });
});

describe("upload checks", () => {
  it("accepts normal docs and rejects empty, binary, oversized or too many", () => {
    expect(checkDocuments([{ name: "a.md", text: "hello" }])).toBeNull();
    expect(checkDocuments([{ name: "a.md", text: "  " }])).toMatch(/empty/);
    expect(checkDocuments([{ name: "a.bin", text: "ab\u0000c" }])).toMatch(/binary/);
    expect(checkDocuments([{ name: "a.md", text: "x".repeat(60001) }])).toMatch(/longer/);
    expect(checkDocuments(Array.from({ length: 6 }, (_, i) => ({ name: `${i}`, text: "x" })))).toMatch(/at most 5/);
  });
  it("builds chunk rows scoped to the workspace", () => {
    const rows = chunkRows(DEMO_DOCUMENTS[0], { documentId: "d", assessmentId: "a", orgId: "o" });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.org_id === "o" && r.assessment_id === "a" && r.text.length <= 2000)).toBe(true);
  });
});
