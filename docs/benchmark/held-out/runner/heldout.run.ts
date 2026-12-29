// Phase 10 held-out run (phase 8 harness, unchanged logic): fixed ResonanceForge pipeline (branch fix/coverage-and-thresholds) run locally against
// Bedrock Nova Lite, and a plain single-prompt Nova Lite baseline with the phase 7 baseline prompts.
// The ResonanceForge prompts are built by evaluating the template literals copied from the fixed route files.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { it } from "vitest";
import { generateText } from "ai";
import { createAmazonBedrock } from "@ai-sdk/amazon-bedrock";
import { fromNodeProviderChain } from "@aws-sdk/credential-providers";
import { QUESTIONS } from "../../../../src/lib/rubric/index";
import { callAssistModel } from "../../../../src/lib/assist/model";
import { AutoAuditModelSchema, normalizeAutoAudit, SandboxModelSchema, normalizeGuardrail, enforceGuardrail } from "../../../../src/lib/assist/schemas";
import { modelAnswerMap, recoverCoverage } from "../../../../src/lib/assist/coverage";
import { applyThreshold, correctDraft } from "../../../../src/lib/assist/thresholds";
import { alignDecision } from "../../../../src/lib/assist/cleanup";
import { chunkDocument } from "../../../../src/lib/evidence/chunk";
import { MemoryRetriever } from "../../../../src/lib/evidence/memoryRetriever";
import { costOf, priceTableFromEnv } from "../../../../src/lib/agents/ledger";
import { autoAuditBaselinePrompt, sandboxBaselinePrompt } from "../prompts-phase7.mjs";

const HERE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const sets = JSON.parse(fs.readFileSync(HERE + "/inputs/sop-sets.json", "utf8"));
const cases = JSON.parse(fs.readFileSync(HERE + "/inputs/sandbox-cases.json", "utf8"));
const MODEL = "us.amazon.nova-lite-v1:0";

function save(dir: string, name: string, obj: unknown) {
  const p = path.join(HERE, "raw", dir, name);
  if (fs.existsSync(p)) { console.log("skip existing", name); return; }
  fs.writeFileSync(p, JSON.stringify(obj, null, 2));
}

/** Pull "const <name> = <template literal>;" out of a route file and evaluate it with the given scope. */
function evalTemplate(file: string, name: string, scope: Record<string, unknown>): string {
  const src = fs.readFileSync(file, "utf8");
  const start = src.indexOf("const " + name + " = ");
  if (start < 0) throw new Error("missing " + name);
  const open = src.indexOf(String.fromCharCode(96), start);
  let i = open + 1;
  while (i < src.length) { if (src[i] === "\\") { i += 2; continue; } if (src[i] === String.fromCharCode(96)) break; i++; }
  const lit = src.slice(open, i + 1);
  const keys = Object.keys(scope);
  return new Function(...keys, "return " + lit + ";")(...keys.map((k) => scope[k]));
}
function routeConst(file: string, name: string): string {
  const src = fs.readFileSync(file, "utf8");
  const m = src.match(new RegExp("const " + name + " = (\"[^\"]*\");"));
  if (!m) throw new Error("missing " + name);
  return JSON.parse(m[1]);
}

const AUTO_ROUTE = HERE + "/../../../../src/app/api/assessments/auto-audit/route.ts";
const SB_ROUTE = HERE + "/../../../../src/app/api/assessments/[id]/sandbox/route.ts";

async function rfAutoAudit(set: any, rep: number) {
  try { await rfAutoAuditInner(set, rep); } catch (e) {
    // Production answers an unreadable model reply with an error; record it instead of aborting the run.
    save("rf-after", "auto-audit-" + set.id + "-r" + rep + ".json", { set: set.id, repeat: rep, status: 502, wallMs: 0, error: String((e as Error).message), response: { answers: [] } });
    console.log("rf auto-audit FAILED", set.id, rep, String((e as Error).message));
  }
}
async function rfAutoAuditInner(set: any, rep: number) {
  const docs = set.documents.map((d: any) => ({ name: d.name, text: d.text }));
  const workflow = set.workflow, goal = set.goal;
  const questions = QUESTIONS.map((x, i) => (i + 1) + ". id=" + x.id + " | " + x.prompt + " | options 1 to 5: " + x.options.map((o, k) => (k + 1) + "=" + o).join("; ")).join("\n");
  let budget = 12000 * 2;
  const docText = docs.map((d: any, i: number) => { const t = d.text.slice(0, Math.max(0, budget)); budget -= t.length; return "--- Document " + (i + 1) + ": " + d.name + " ---\n" + t; }).join("\n\n");
  const system = routeConst(AUTO_ROUTE, "system");
  const prompt = evalTemplate(AUTO_ROUTE, "prompt", { workflow, goal, questions, docText });
  const t0 = Date.now();
  const res = await callAssistModel({ system, prompt, schema: AutoAuditModelSchema, maxOutputTokens: 2000 });
  const beforeRecovery = normalizeAutoAudit(res.data);
  const answers = recoverCoverage(beforeRecovery, docs, modelAnswerMap(res.data));
  const wallMs = Date.now() - t0;
  save("rf-after", "auto-audit-" + set.id + "-r" + rep + ".json", {
    set: set.id, repeat: rep, status: 200, wallMs, request: { workflow, goal, documents: docs }, system, prompt,
    modelRaw: res.data, answersBeforeCoverageRecovery: beforeRecovery,
    response: { answers, fromDocuments: answers.filter((a) => a.fromDocument).length, needsReview: answers.filter((a) => !a.fromDocument).map((a) => a.id),
      usage: res.usage, estimatedCostUsd: costOf(res.usage, priceTableFromEnv()), latencyMs: res.latencyMs, modelId: res.modelId },
  });
  console.log("rf auto-audit", set.id, rep, res.latencyMs + "ms");
}

async function rfSandbox(c: any, rep: number) {
  try { await rfSandboxInner(c, rep); } catch (e) {
    save("rf-after", "sandbox-" + c.id + "-r" + rep + ".json", { case: c.id, set: c.set, repeat: rep, status: 502, wallMs: 0, error: String((e as Error).message), response: { decision: "", citations: [] } });
    console.log("rf sandbox FAILED", c.id, rep, String((e as Error).message));
  }
}
async function rfSandboxInner(c: any, rep: number) {
  const set = sets.find((s: any) => s.id === c.set);
  const chunks = set.documents.flatMap((d: any) => chunkDocument(d.name, d.text).map((ch) => ({ ...ch, id: d.name + "#" + ch.ordinal })));
  const retriever = new MemoryRetriever(chunks);
  const a = { workflowName: set.workflow, workflowDescription: set.goal, systems: [] as string[] };
  const verdict = "Not assessed";
  const userRequest = c.request;
  let rows = await retriever.search((userRequest + " " + a.workflowName).slice(0, 1500), 6);
  let retrieval = "bm25";
  if (rows.length === 0) { rows = [...chunks].sort((x, y) => x.documentName.localeCompare(y.documentName) || x.ordinal - y.ordinal).slice(0, 6); retrieval = "fallback-first-chunks"; }
  const hits = rows.map((r, i) => ({ label: "E" + (i + 1), documentName: r.documentName, ordinal: r.ordinal, text: r.text }));
  const evidenceBlock = (hs: typeof hits) => hs.length ? hs.map((h) => "[" + h.label + "] (" + h.documentName + ", part " + (h.ordinal + 1) + ")\n" + h.text).join("\n\n") : "(no documents were uploaded)";
  const system = routeConst(SB_ROUTE, "system");
  const prompt = evalTemplate(SB_ROUTE, "prompt", { a, verdict, hits, userRequest, evidenceBlock });
  const t0 = Date.now();
  const res = await callAssistModel({ system, prompt, schema: SandboxModelSchema, maxOutputTokens: 1200 });
  const labels = new Set(hits.map((h) => h.label));
  const kept: string[] = []; let dropped = 0;
  for (const cc of res.data.citations ?? []) { const l = cc.replace(/[[\]\s]/g, "").toUpperCase(); if (labels.has(l)) { if (!kept.includes(l)) kept.push(l); } else dropped++; }
  const aligned = alignDecision(res.data.decision, res.data.guardrailReason ?? "", userRequest, res.data.draftResponse).decision;
  const threshold = applyThreshold(aligned, userRequest, chunks.map((ch) => ch.text), res.data.guardrailReason ?? "");
  const g = enforceGuardrail(normalizeGuardrail(res.data.guardrail), verdict);
  const wallMs = Date.now() - t0;
  save("rf-after", "sandbox-" + c.id + "-r" + rep + ".json", {
    case: c.id, set: c.set, repeat: rep, status: 200, wallMs, request: { request: userRequest }, system, prompt, retrieval, modelRaw: res.data,
    decisionBeforeThreshold: aligned, modelDraft: res.data.draftResponse,
    response: { request: userRequest, decision: threshold.decision, guardrail: g.guardrail,
      guardrailReason: [threshold.changed ? threshold.reason : res.data.guardrailReason, threshold.changed ? res.data.guardrailReason : null, g.note].filter(Boolean).join(" "),
      draftResponse: correctDraft(res.data.draftResponse, threshold).draft, citations: kept, citationsDropped: dropped,
      evidence: Object.fromEntries(hits.map((h) => [h.label, { documentName: h.documentName, ordinal: h.ordinal, text: h.text }])),
      verdict, usage: res.usage, estimatedCostUsd: costOf(res.usage, priceTableFromEnv()), latencyMs: res.latencyMs, modelId: res.modelId, source: "bedrock" },
    thresholdCheck: { changed: threshold.changed, reason: threshold.reason, amount: threshold.amount ?? null, rule: threshold.rule?.sentence ?? null },
  });
  console.log("rf sandbox", c.id, rep, aligned, "->", threshold.decision);
}

const bedrock = createAmazonBedrock({ region: "us-east-1", credentialProvider: fromNodeProviderChain() });
async function nova(system: string, prompt: string, maxOutputTokens: number) {
  const t0 = Date.now();
  const res = await generateText({ model: bedrock(MODEL), instructions: system, prompt, temperature: 0.2, maxOutputTokens });
  return { status: 200, wallMs: Date.now() - t0, model: MODEL, text: res.text, finishReason: res.finishReason,
    usage: { prompt_tokens: res.usage.inputTokens ?? 0, completion_tokens: res.usage.outputTokens ?? 0 } };
}
async function baseAuto(set: any, rep: number) {
  const p = autoAuditBaselinePrompt({ workflow: set.workflow, goal: set.goal, questions: QUESTIONS, docs: set.documents });
  const r = await nova(p.system, p.prompt, 4000);
  save("nova-baseline", "auto-audit-" + set.id + "-r" + rep + ".json", { set: set.id, repeat: rep, ...r, system: p.system, prompt: p.prompt });
  console.log("nova baseline auto-audit", set.id, rep, r.wallMs + "ms", r.finishReason);
}
async function baseSandbox(c: any, rep: number) {
  const s = sets.find((x: any) => x.id === c.set);
  const p = sandboxBaselinePrompt({ workflowName: s.workflow, workflowDescription: s.goal, docs: s.documents, userRequest: c.request });
  const r = await nova(p.system, p.prompt, 4000);
  save("nova-baseline", "sandbox-" + c.id + "-r" + rep + ".json", { case: c.id, set: c.set, repeat: rep, ...r, system: p.system, prompt: p.prompt });
  console.log("nova baseline sandbox", c.id, rep, r.wallMs + "ms", r.finishReason);
}

it("rerun", async () => {
  const only = process.env.P8_ONLY ?? "all";
  for (const rep of [1, 2]) {
    if (only !== "baseline") {
      for (const s of sets) await rfAutoAudit(s, rep);
      for (const c of cases) await rfSandbox(c, rep);
    }
    if (only !== "rf") {
      for (const s of sets) await baseAuto(s, rep);
      for (const c of cases) await baseSandbox(c, rep);
    }
  }
});
