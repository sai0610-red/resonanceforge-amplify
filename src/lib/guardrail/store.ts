import "server-only";
import { compileGuardrailPack, confirmAll, packHashOf } from "@/lib/guardrail/compile";
import { generateTests, runGeneratedTests, withGeneratedTests } from "@/lib/guardrail/generateTests";
import { evaluateAction } from "@/lib/guardrail/evaluate";
import type { CompiledRule, GuardrailPack, ProposedAction } from "@/lib/guardrail/types";
import { userClient } from "@/lib/server/backendStore";

type Client = ReturnType<typeof userClient>;

export async function loadSopDocs(client: Client, assessmentId: string): Promise<{ name: string; text: string }[]> {
  const docs = await client.from("evidence_documents").select("id, name").eq("assessment_id", assessmentId).limit(50);
  if (docs.error) throw new Error(docs.error.message);
  const rows = (docs.data ?? []) as { id: string; name: string }[];
  if (rows.length === 0) return [];
  const out: { name: string; text: string }[] = [];
  for (const d of rows) {
    const chunks = await client.from("evidence_chunks").select("text, ordinal").eq("document_id", d.id).order("ordinal").limit(200);
    if (chunks.error) throw new Error(chunks.error.message);
    const text = ((chunks.data ?? []) as { text: string }[]).map((c) => c.text).join("\n");
    if (text.trim()) out.push({ name: d.name, text });
  }
  // Fallback: chunks without document_id linkage — use assessment_id
  if (out.length === 0) {
    const all = await client.from("evidence_chunks").select("text, document_name").eq("assessment_id", assessmentId).limit(200);
    if (all.error) throw new Error(all.error.message);
    const byName = new Map<string, string[]>();
    for (const c of (all.data ?? []) as { text: string; document_name: string }[]) {
      const list = byName.get(c.document_name) ?? [];
      list.push(c.text);
      byName.set(c.document_name, list);
    }
    for (const [name, parts] of byName) out.push({ name, text: parts.join("\n") });
  }
  return out;
}

export async function latestPackRow(client: Client, assessmentId: string) {
  const res = await client.from("guardrail_packs")
    .select("id, org_id, assessment_id, version, status, source_hash, pack_hash, needs_review, step_map, created_at")
    .eq("assessment_id", assessmentId)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (res.error) throw new Error(res.error.message);
  return res.data as null | {
    id: string; org_id: string; assessment_id: string; version: number; status: string;
    source_hash: string; pack_hash: string; needs_review: unknown; step_map: unknown; created_at: string;
  };
}

export async function loadPack(client: Client, assessmentId: string): Promise<{ row: NonNullable<Awaited<ReturnType<typeof latestPackRow>>>; pack: GuardrailPack; ruleRows: { id: string; rule_key: string; review_status: string }[] } | null> {
  const row = await latestPackRow(client, assessmentId);
  if (!row) return null;
  const rulesRes = await client.from("guardrail_rules").select("*").eq("pack_id", row.id);
  if (rulesRes.error) throw new Error(rulesRes.error.message);
  const testsRes = await client.from("guardrail_tests").select("*").eq("pack_id", row.id);
  if (testsRes.error) throw new Error(testsRes.error.message);
  const ruleRows = (rulesRes.data ?? []) as Record<string, unknown>[];
  const rules: CompiledRule[] = ruleRows.map((r) => ({
    ruleKey: String(r.rule_key),
    type: r.type as CompiledRule["type"],
    params: r.params as CompiledRule["params"],
    effect: r.effect as CompiledRule["effect"],
    sourceSentence: String(r.source_sentence),
    documentName: String(r.document_name),
    extractedBy: r.extracted_by as CompiledRule["extractedBy"],
    reviewStatus: r.review_status as CompiledRule["reviewStatus"],
  }));
  const tests = ((testsRes.data ?? []) as Record<string, unknown>[]).map((t) => ({
    ruleKey: String(t.rule_key),
    name: String(t.name),
    action: t.action as ProposedAction,
    expected: t.expected as ProposedAction extends never ? never : import("@/lib/guardrail/types").GuardrailDecision,
    origin: t.origin as "generated" | "manual",
  }));
  const pack: GuardrailPack = {
    version: row.version,
    status: row.status as GuardrailPack["status"],
    sourceHash: row.source_hash,
    packHash: row.pack_hash,
    rules,
    needsReview: (row.needs_review as GuardrailPack["needsReview"]) ?? [],
    stepMap: (row.step_map as GuardrailPack["stepMap"]) ?? [],
    tests,
  };
  return {
    row,
    pack,
    ruleRows: ruleRows.map((r) => ({ id: String(r.id), rule_key: String(r.rule_key), review_status: String(r.review_status) })),
  };
}

export async function persistDraft(
  client: Client,
  orgId: string,
  assessmentId: string,
  pack: GuardrailPack,
): Promise<{ packId: string; version: number }> {
  const latest = await latestPackRow(client, assessmentId);
  const version = (latest?.version ?? 0) + 1;
  if (latest && latest.status !== "superseded") {
    await client.from("guardrail_packs").update({ status: "superseded" }).eq("id", latest.id);
  }
  const ins = await client.from("guardrail_packs").insert({
    org_id: orgId,
    assessment_id: assessmentId,
    version,
    status: pack.status,
    source_hash: pack.sourceHash,
    pack_hash: pack.packHash || "",
    needs_review: pack.needsReview,
    step_map: pack.stepMap,
  }).select("id").single();
  if (ins.error) throw new Error(ins.error.message);
  const packId = (ins.data as { id: string }).id;
  if (pack.rules.length) {
    const rows = pack.rules.map((r) => ({
      org_id: orgId,
      pack_id: packId,
      rule_key: r.ruleKey,
      type: r.type,
      params: r.params,
      effect: r.effect,
      source_sentence: r.sourceSentence,
      document_name: r.documentName,
      extracted_by: r.extractedBy,
      review_status: r.reviewStatus,
    }));
    const r = await client.from("guardrail_rules").insert(rows);
    if (r.error) throw new Error(r.error.message);
  }
  return { packId, version };
}

export async function persistTests(client: Client, orgId: string, packId: string, pack: GuardrailPack) {
  await client.from("guardrail_tests").delete().eq("pack_id", packId);
  if (!pack.tests.length) return;
  const rows = pack.tests.map((t) => ({
    org_id: orgId,
    pack_id: packId,
    rule_key: t.ruleKey,
    name: t.name,
    action: t.action,
    expected: t.expected,
    origin: t.origin,
  }));
  const r = await client.from("guardrail_tests").insert(rows);
  if (r.error) throw new Error(r.error.message);
}

export { compileGuardrailPack, confirmAll, packHashOf, generateTests, runGeneratedTests, withGeneratedTests, evaluateAction };
