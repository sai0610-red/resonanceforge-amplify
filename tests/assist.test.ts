import { describe, expect, it, vi, beforeEach } from "vitest";
import { AutoAuditModelSchema, FixKitModelSchema, SandboxModelSchema, enforceGuardrail, normalizeAutoAudit, normalizeGuardrail } from "../src/lib/assist/schemas";
import { fixKitFromModel } from "../src/lib/assist/fixkit";
import { QUESTIONS } from "../src/lib/rubric";
import { DEMO_TEMPLATES } from "../src/lib/demo/templates";
import { DEMO_SCENARIOS, demoAutoAudit, demoFixKit, demoSandbox } from "../src/lib/demo/assistDemo";

describe("auto-audit schema and normalization", () => {
  it("returns exactly 15 answers in question order", () => {
    const raw = AutoAuditModelSchema.parse({ answers: [{ id: QUESTIONS[3].id, answer: 4, reason: "Doc says so" }] });
    const out = normalizeAutoAudit(raw);
    expect(out.map((a) => a.id)).toEqual(QUESTIONS.map((q) => q.id));
    expect(out[3]).toEqual({ id: QUESTIONS[3].id, answer: 4, reason: "Doc says so", fromDocument: true });
  });
  it("fills a cautious default of 2 when a document does not cover a question", () => {
    const out = normalizeAutoAudit({ answers: [] });
    expect(out).toHaveLength(15);
    for (const a of out) { expect(a.answer).toBe(2); expect(a.fromDocument).toBe(false); expect(a.reason).toMatch(/cautious/); }
  });
  it("accepts record-shaped answers, string numbers, drops unknown ids and out-of-range values", () => {
    const raw = AutoAuditModelSchema.parse({ answers: { [QUESTIONS[0].id]: { answer: "3", evidence: "quoted" }, [QUESTIONS[1].id]: 9, nope: 5 } });
    const out = normalizeAutoAudit(raw);
    expect(out[0]).toMatchObject({ answer: 3, reason: "quoted", fromDocument: true });
    expect(out[1]).toMatchObject({ answer: 2, fromDocument: false });
  });
});

describe("sandbox guardrails", () => {
  it("normalizes loose guardrail text", () => {
    expect(normalizeGuardrail("Auto-safe")).toBe("auto_safe");
    expect(normalizeGuardrail("BLOCKED")).toBe("blocked");
    expect(normalizeGuardrail("needs human approval")).toBe("needs_human_approval");
    expect(normalizeGuardrail("whatever")).toBe("needs_human_approval");
  });
  it("forces human approval when the verdict is not Ready for pilot", () => {
    expect(enforceGuardrail("auto_safe", "Needs work").guardrail).toBe("needs_human_approval");
    expect(enforceGuardrail("auto_safe", "Not ready").note).toMatch(/Needs work|Not ready/);
    expect(enforceGuardrail("auto_safe", "Ready for pilot").guardrail).toBe("auto_safe");
    expect(enforceGuardrail("blocked", "Needs work").guardrail).toBe("blocked");
  });
  it("validates the sandbox and fix kit model shapes", () => {
    expect(SandboxModelSchema.safeParse({ decision: "Approve", guardrail: "auto_safe", draftResponse: "ok" }).success).toBe(true);
    expect(SandboxModelSchema.safeParse({ decision: "Approve", guardrail: "auto_safe" }).success).toBe(false);
    expect(FixKitModelSchema.safeParse({ sop: { markdown: "a" }, accessRequestEmail: { markdown: "b" }, pilotChecklist: { markdown: "c" } }).success).toBe(true);
    expect(FixKitModelSchema.safeParse({ sop: { markdown: "" } }).success).toBe(false);
  });
  it("turns fix kit model output into three artifacts with .md filenames", () => {
    const arts = fixKitFromModel(FixKitModelSchema.parse({ sop: { markdown: " # SOP " }, accessRequestEmail: { title: "Email", markdown: "Hi" }, pilotChecklist: { markdown: "- [ ] x" } }));
    expect(arts.map((a) => a.key)).toEqual(["sop", "accessRequestEmail", "pilotChecklist"]);
    expect(arts[0].markdown).toBe("# SOP");
    expect(arts[1].title).toBe("Email");
    for (const a of arts) expect(a.filename).toMatch(/\.md$/);
  });
});

describe("demo assist data ($0, deterministic)", () => {
  it.each(DEMO_TEMPLATES.map((t) => t.id))("%s has 3 scenarios that cite real sample documents", (id) => {
    const t = DEMO_TEMPLATES.find((x) => x.id === id)!;
    const sc = DEMO_SCENARIOS[id];
    expect(sc).toHaveLength(3);
    for (const s of sc) {
      const r = demoSandbox(id, { scenarioId: s.id });
      expect(r.request).toBe(s.request);
      expect(r.citations.length).toBeGreaterThan(0);
      for (const c of r.citations) { expect(r.evidence[c]).toBeTruthy(); expect(t.documents.map((d) => d.name)).toContain(r.evidence[c].documentName); }
      expect(["auto_safe", "needs_human_approval", "blocked"]).toContain(r.guardrail);
      expect(r.draftResponse.length).toBeGreaterThan(20);
      expect(r.source).toBe("demo");
    }
  });
  it("matches a typed request to the closest scenario", () => {
    const r = demoSandbox("logistics", { request: "Carrier invoice #8841 is $1,420 above PO #4410" });
    expect(r.matchedScenario).toBe("l1");
    expect(demoSandbox("healthcare", { request: "Prior-auth packet is missing imaging date" }).matchedScenario).toBe("h1");
    expect(demoSandbox("manufacturing", { request: "pasting employee data into public chat" }).guardrail).toBe("blocked");
  });
  it("escalates a typed request that matches nothing", () => {
    const r = demoSandbox("logistics", { request: "zzqx vvbn" });
    expect(r.matchedScenario).toBeNull();
    expect(r.guardrail).toBe("needs_human_approval");
    expect(r.citations).toEqual([]);
  });
  it.each(DEMO_TEMPLATES.map((t) => t.id))("%s fix kit has the three artifacts", (id) => {
    const kit = demoFixKit(id);
    expect(kit.map((a) => a.key)).toEqual(["sop", "accessRequestEmail", "pilotChecklist"]);
    for (const a of kit) { expect(a.markdown.length).toBeGreaterThan(200); expect(a.filename).toMatch(/\.md$/); }
    expect(kit[2].markdown).toMatch(/\[ \]/);
  });
  it.each(DEMO_TEMPLATES.map((t) => t.id))("%s doc-first preview mirrors the template answers", (id) => {
    const t = DEMO_TEMPLATES.find((x) => x.id === id)!;
    const rows = demoAutoAudit(id);
    expect(rows).toHaveLength(15);
    for (const r of rows) { expect(r.answer).toBe(t.answers[r.id as keyof typeof t.answers]); expect(r.answer).toBeGreaterThanOrEqual(1); expect(r.answer).toBeLessThanOrEqual(5); }
  });
});

// ---- Route tests with mocked backend and model: no network, no Bedrock. ----
const state = vi.hoisted(() => ({
  member: true,
  assessment: null as null | Record<string, unknown>,
  reservation: { allowed: true, used: 1, limit: 10, reservation: "res-1" } as Record<string, unknown>,
  model: null as null | unknown,
  modelError: false,
  settled: [] as boolean[],
  reserved: [] as string[],
  evidence: [] as { document_name: string; ordinal: number; text: string }[],
}));

vi.mock("server-only", () => ({}));
vi.mock("../src/lib/server/backendStore", () => ({
  userClient: () => ({
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      const self = () => chain;
      Object.assign(chain, {
        select: self, eq: self, order: self, limit: async () => ({ data: state.evidence, error: null }),
        maybeSingle: async () => table === "organizations" ? { data: state.member ? { id: "o" } : null, error: null } : { data: state.assessment, error: null },
      });
      return chain;
    },
    rpc: async (fn: string, args: Record<string, unknown>) => {
      if (fn === "reserve_ai_assist") { state.reserved.push(String(args.p_feature)); return { data: state.reservation, error: null }; }
      if (fn === "settle_ai_assist") { state.settled.push(Boolean(args.p_succeeded)); return { data: true, error: null }; }
      if (fn === "search_evidence") return { data: state.evidence, error: null };
      return { data: null, error: { message: "unknown rpc" } };
    },
  }),
}));
vi.mock("../src/lib/assist/model", () => ({
  callAssistModel: async () => {
    if (state.modelError) throw new Error("model down");
    return { data: state.model, usage: { inputTokens: 1000, outputTokens: 500 }, latencyMs: 10, modelId: "us.amazon.nova-lite-v1:0" };
  },
}));

const ORG = "11111111-1111-4111-8111-111111111111";
const ASM = "22222222-2222-4222-8222-222222222222";
const post = (url: string, body: unknown, auth = true) => new Request(url, { method: "POST", headers: { "content-type": "application/json", ...(auth ? { authorization: "Bearer t" } : {}) }, body: JSON.stringify(body) });
const params = (id: string) => ({ params: Promise.resolve({ id }) });

beforeEach(() => {
  state.member = true;
  state.assessment = { id: ASM, org_id: ORG, workflow_name: "Invoice matching", workflow_description: "Clerks match", systems: ["ERP"], answers: {}, verdict: "Needs work", report: { verdict: "Needs work", verdictReasons: [], gapToGo: { moves: [] }, diagnosis: { claimChecks: [] } }, organizations: { name: "Acme" } };
  state.reservation = { allowed: true, used: 1, limit: 10, reservation: "res-1" };
  state.modelError = false;
  state.settled = []; state.reserved = [];
  state.evidence = [{ document_name: "AP procedure.md", ordinal: 0, text: "Invoices above 250 dollars are held." }];
});

describe("POST /api/assessments/auto-audit", () => {
  it("requires sign-in", async () => {
    const { POST } = await import("../src/app/api/assessments/auto-audit/route");
    expect((await POST(post("http://x/api/assessments/auto-audit", { orgId: ORG }, false))).status).toBe(401);
  });
  it("rejects a bad workspace id and no documents", async () => {
    const { POST } = await import("../src/app/api/assessments/auto-audit/route");
    expect((await POST(post("http://x/a", { orgId: "nope", documents: [{ text: "x" }] }))).status).toBe(400);
    expect((await POST(post("http://x/a", { orgId: ORG, documents: [] }))).status).toBe(400);
    expect(state.reserved).toEqual([]);
  });
  it("hides workspaces the user is not in", async () => {
    state.member = false;
    const { POST } = await import("../src/app/api/assessments/auto-audit/route");
    expect((await POST(post("http://x/a", { orgId: ORG, documents: [{ name: "a", text: "SOP" }] }))).status).toBe(404);
  });
  it("returns 429 when the daily quota is used", async () => {
    state.reservation = { allowed: false, scope: "workspace", used: 5, limit: 5 };
    const { POST } = await import("../src/app/api/assessments/auto-audit/route");
    const res = await POST(post("http://x/a", { orgId: ORG, documents: [{ name: "a", text: "SOP" }] }));
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/5 auto-fill/);
  });
  it("proposes 15 answers and settles the reservation", async () => {
    state.model = { answers: [{ id: QUESTIONS[0].id, answer: 5, reason: "Documented" }] };
    const { POST } = await import("../src/app/api/assessments/auto-audit/route");
    const res = await POST(post("http://x/a", { orgId: ORG, workflow: "Invoices", documents: [{ name: "a", text: "SOP" }] }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.answers).toHaveLength(15);
    expect(body.fromDocuments).toBe(1);
    expect(body.answers[1].answer).toBe(2);
    expect(body.estimatedCostUsd).toBeGreaterThan(0);
    expect(state.reserved).toEqual(["auto_audit"]);
    expect(state.settled).toEqual([true]);
  });
  it("refunds the quota when the model fails", async () => {
    state.modelError = true;
    const { POST } = await import("../src/app/api/assessments/auto-audit/route");
    expect((await POST(post("http://x/a", { orgId: ORG, documents: [{ name: "a", text: "SOP" }] }))).status).toBe(502);
    expect(state.settled).toEqual([false]);
  });
});

describe("POST /api/assessments/[id]/sandbox", () => {
  it("validates auth, id and request", async () => {
    const { POST } = await import("../src/app/api/assessments/[id]/sandbox/route");
    expect((await POST(post("http://x/s", { request: "hello" }, false), params(ASM))).status).toBe(401);
    expect((await POST(post("http://x/s", { request: "hello" }), params("bad"))).status).toBe(404);
    expect((await POST(post("http://x/s", { request: "a" }), params(ASM))).status).toBe(400);
    expect((await POST(post("http://x/s", { request: "x".repeat(1001) }), params(ASM))).status).toBe(413);
  });
  it("returns 404 for an assessment outside the user's workspaces", async () => {
    state.assessment = null;
    const { POST } = await import("../src/app/api/assessments/[id]/sandbox/route");
    expect((await POST(post("http://x/s", { request: "hello there" }), params(ASM))).status).toBe(404);
  });
  it("enforces the 10 per day sandbox quota", async () => {
    state.reservation = { allowed: false, scope: "workspace", used: 10, limit: 10 };
    const { POST } = await import("../src/app/api/assessments/[id]/sandbox/route");
    const res = await POST(post("http://x/s", { request: "hello there" }), params(ASM));
    expect(res.status).toBe(429);
    expect(state.reserved).toEqual(["sandbox"]);
  });
  it("keeps only real citations and forces human approval when not Ready", async () => {
    state.model = { decision: "Approve", guardrail: "auto_safe", guardrailReason: "Within limits.", draftResponse: "Approved.", citations: ["[E1]", "E9"] };
    const { POST } = await import("../src/app/api/assessments/[id]/sandbox/route");
    const res = await POST(post("http://x/s", { request: "Invoice 80 dollars above PO" }), params(ASM));
    expect(res.status).toBe(200);
    const b = await res.json();
    expect(b.citations).toEqual(["E1"]);
    expect(b.citationsDropped).toBe(1);
    expect(b.guardrail).toBe("needs_human_approval");
    expect(b.evidence.E1.documentName).toBe("AP procedure.md");
    expect(b.source).toBe("bedrock");
    expect(state.settled).toEqual([true]);
  });
  it("allows auto-safe when the verdict is Ready for pilot", async () => {
    state.assessment = { ...state.assessment!, report: { verdict: "Ready for pilot" } };
    state.model = { decision: "Approve", guardrail: "auto_safe", draftResponse: "Done.", citations: ["E1"] };
    const { POST } = await import("../src/app/api/assessments/[id]/sandbox/route");
    expect((await (await POST(post("http://x/s", { request: "routine request" }), params(ASM))).json()).guardrail).toBe("auto_safe");
  });
  it("refunds on model failure", async () => {
    state.modelError = true;
    const { POST } = await import("../src/app/api/assessments/[id]/sandbox/route");
    expect((await POST(post("http://x/s", { request: "hello there" }), params(ASM))).status).toBe(502);
    expect(state.settled).toEqual([false]);
  });
});

describe("POST /api/assessments/[id]/fix-kit", () => {
  it("requires sign-in and a stored report", async () => {
    const { POST } = await import("../src/app/api/assessments/[id]/fix-kit/route");
    expect((await POST(post("http://x/f", {}, false), params(ASM))).status).toBe(401);
    state.assessment = { ...state.assessment!, report: null };
    state.settled = [];
    expect((await POST(post("http://x/f", {}), params(ASM))).status).toBe(409);
    expect(state.reserved).toEqual([]); // no quota used without a report
  });
  it("returns three artifacts and enforces the fix kit quota", async () => {
    state.model = { sop: { markdown: "# SOP" }, accessRequestEmail: { markdown: "Subject: access" }, pilotChecklist: { markdown: "- [ ] x" } };
    const { POST } = await import("../src/app/api/assessments/[id]/fix-kit/route");
    state.reserved = [];
    const res = await POST(post("http://x/f", {}), params(ASM));
    expect(res.status).toBe(200);
    expect((await res.json()).artifacts).toHaveLength(3);
    expect(state.reserved).toEqual(["fix_kit"]);
    state.reservation = { allowed: false, scope: "workspace", used: 3, limit: 3 };
    expect((await POST(post("http://x/f", {}), params(ASM))).status).toBe(429);
  });
  it("refunds on failure", async () => {
    state.modelError = true;
    const { POST } = await import("../src/app/api/assessments/[id]/fix-kit/route");
    expect((await POST(post("http://x/f", {}), params(ASM))).status).toBe(502);
    expect(state.settled).toEqual([false]);
  });
});
