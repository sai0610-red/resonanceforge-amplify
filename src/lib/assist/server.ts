import "server-only";
import { userClient } from "@/lib/server/backendStore";

type Client = ReturnType<typeof userClient>;
export type AssistFeature = "auto_audit" | "sandbox" | "fix_kit";

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const FEATURE_LABEL: Record<AssistFeature, string> = { auto_audit: "auto-fill", sandbox: "test-drive", fix_kit: "fix kit" };

export function bearer(request: Request): string | null {
  return request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1] ?? null;
}

export interface Reservation { allowed: boolean; scope?: string; used: number; limit: number; reservation?: string }

export async function reserveAssist(client: Client, orgId: string, feature: AssistFeature): Promise<Reservation> {
  const { data, error } = await client.rpc("reserve_ai_assist", { p_org: orgId, p_feature: feature });
  if (error) throw new Error(error.message);
  return data as Reservation;
}

export async function settleAssist(client: Client, reservation: string | undefined, ok: boolean) {
  if (!reservation) return;
  try { await client.rpc("settle_ai_assist", { p_reservation: reservation, p_succeeded: ok }); } catch { /* pending reservations stop counting after 5 minutes */ }
}

export function quotaMessage(r: Reservation, feature: AssistFeature): string {
  if (r.scope === "global") return `AI assists are paused: the app has used its ${r.limit} AI assist calls for this month. The demo and the what-if tools still work.`;
  return `This workspace has used its ${r.limit} ${FEATURE_LABEL[feature]} calls for the last 24 hours. Try again later.`;
}

export async function isMember(client: Client, orgId: string): Promise<boolean> {
  const { data, error } = await client.from("organizations").select("id").eq("id", orgId).maybeSingle();
  if (error) throw new Error(error.message);
  return Boolean(data);
}

export interface AssistAssessment {
  id: string; orgId: string; orgName: string; workflowName: string; workflowDescription: string; systems: string[]; answers: unknown; verdict: string | null; report: unknown;
}

export async function loadAssessment(client: Client, id: string): Promise<AssistAssessment | null> {
  const { data, error } = await client.from("assessments")
    .select("id, org_id, workflow_name, workflow_description, systems, answers, verdict, report, organizations(name)")
    .eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  const row = data as unknown as { id: string; org_id: string; workflow_name: string; workflow_description: string; systems: string[] | null; answers: unknown; verdict: string | null; report: unknown; organizations: { name: string } | { name: string }[] | null };
  const org = Array.isArray(row.organizations) ? row.organizations[0]?.name : row.organizations?.name;
  return { id: row.id, orgId: row.org_id, orgName: org ?? "", workflowName: row.workflow_name, workflowDescription: row.workflow_description, systems: row.systems ?? [], answers: row.answers, verdict: row.verdict, report: row.report };
}

export interface EvidenceHit { label: string; documentName: string; ordinal: number; text: string }

/** Postgres full-text search over the assessment's chunks, labelled E1..En. Falls back to the first chunks if nothing matches. */
export async function retrieveEvidence(client: Client, assessmentId: string, query: string, k = 6): Promise<EvidenceHit[]> {
  const { data, error } = await client.rpc("search_evidence", { p_assessment: assessmentId, p_query: query.slice(0, 1500), p_k: k });
  if (error) throw new Error(error.message);
  let rows = (data ?? []) as { document_name: string; ordinal: number; text: string }[];
  if (rows.length === 0) {
    const all = await client.from("evidence_chunks").select("document_name, ordinal, text").eq("assessment_id", assessmentId).order("document_name").order("ordinal").limit(k);
    if (all.error) throw new Error(all.error.message);
    rows = (all.data ?? []) as typeof rows;
  }
  return rows.map((r, i) => ({ label: `E${i + 1}`, documentName: r.document_name, ordinal: r.ordinal, text: r.text }));
}

export function evidenceBlock(hits: EvidenceHit[]): string {
  return hits.length ? hits.map((h) => `[${h.label}] (${h.documentName}, part ${h.ordinal + 1})\n${h.text}`).join("\n\n") : "(no documents were uploaded)";
}

export function keepCitations(cited: string[], hits: EvidenceHit[]): { kept: string[]; dropped: number } {
  const labels = new Set(hits.map((h) => h.label));
  const kept: string[] = [];
  let dropped = 0;
  for (const c of cited) {
    const l = c.replace(/[[\]\s]/g, "").toUpperCase();
    if (labels.has(l)) { if (!kept.includes(l)) kept.push(l); } else dropped++;
  }
  return { kept, dropped };
}

export function jsonError(message: string, status: number) {
  return Response.json({ error: message }, { status });
}
