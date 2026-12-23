import "server-only";
import { createClient } from "@aws-amplifygen3/backend-client-js";
import type { Report, EvidenceRetriever } from "../agents/pipeline";
import type { AssessmentStore } from "./runAssessment";

type Client = ReturnType<typeof createClient>;

/** A Data API client that acts as the signed-in user, so row level security decides every read and write. */
export function userClient(token: string): Client {
  const url = process.env.AMPLIFY_BACKEND_URL;
  const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("Backend URL or publishable key missing");
  return createClient(url, key, { webTokenProvider: async () => token, db: { timeout: 15000 } });
}

function must<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as T;
}

export function backendStore(client: Client): AssessmentStore {
  return {
    async getAssessment(id) {
      const res = await client.from("assessments")
        .select("id, org_id, workflow_name, workflow_description, systems, answers, status, updated_at, organizations(name)")
        .eq("id", id).maybeSingle();
      const row = must(res, "load assessment") as unknown as null | {
        id: string; org_id: string; workflow_name: string; workflow_description: string; systems: string[]; answers: unknown; status: string; updated_at: string | null;
        organizations: { name: string } | { name: string }[] | null;
      };
      if (!row) return null;
      return { id: row.id, orgId: row.org_id, orgName: (Array.isArray(row.organizations) ? row.organizations[0]?.name : row.organizations?.name) ?? "", workflowName: row.workflow_name, workflowDescription: row.workflow_description, systems: row.systems ?? [], answers: row.answers, status: row.status, updatedAt: row.updated_at };
    },
    async runsSince(orgId, since) {
      const res = await client.from("runs").select("id", { count: "exact", head: true }).eq("org_id", orgId).gte("created_at", since.toISOString());
      if (res.error) throw new Error(`count runs: ${res.error.message}`);
      return res.count ?? 0;
    },
    async startRun(a) {
      must(await client.from("assessments").update({ status: "running", updated_at: new Date().toISOString() }).eq("id", a.id).select("id"), "mark running");
      const row = must(await client.from("runs").insert({ assessment_id: a.id, org_id: a.orgId }).select("id").single(), "start run") as { id: string };
      return row.id;
    },
    async finishRun(runId, a, report: Report) {
      must(await client.from("runs").update({ status: "complete", model_id: report.ledger[0]?.modelId ?? null, ledger: report.ledger, totals: report.totals }).eq("id", runId).select("id"), "finish run");
      must(await client.from("assessments").update({ status: "complete", verdict: report.verdict, report, updated_at: new Date().toISOString() }).eq("id", a.id).select("id"), "save report");
    },
    async failRun(runId, a, message) {
      const r = await client.from("runs").update({ status: "failed", error: message.slice(0, 500) }).eq("id", runId);
      const s = await client.from("assessments").update({ status: "failed", updated_at: new Date().toISOString() }).eq("id", a.id);
      // Best effort: if the sign-in expired mid-run these writes are refused and the run stays "running"
      // until isStaleRun lets the next request take it over.
      if (r.error || s.error) console.error(JSON.stringify({ level: "warn", event: "fail_run_not_recorded", run: r.error?.message, assessment: s.error?.message }));
    },
    retriever(a): EvidenceRetriever {
      return {
        async search(query, k) {
          const rows = must(await client.rpc("search_evidence", { p_assessment: a.id, p_query: query, p_k: k }), "search evidence") as { id: string; document_name: string; ordinal: number; text: string }[];
          return rows.map((r) => ({ id: r.id, documentName: r.document_name, ordinal: r.ordinal, text: r.text }));
        },
      };
    },
  };
}
