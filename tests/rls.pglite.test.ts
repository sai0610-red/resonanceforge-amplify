/**
 * Applies the real migrations to an in-process Postgres (PGlite) with a stand-in for the Amplify
 * auth schema, then checks tenant isolation and the share-link functions as real database roles.
 * The deployed backend runs Postgres 17 with its own auth.uid(); this stub mirrors its contract:
 * the signed-in user's id as text, null for anon.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const dir = join(__dirname, "..", "migrations");
let db: PGlite;

async function as<T = Record<string, unknown>>(user: string | null, q: string, params: unknown[] = []): Promise<T[]> {
  await db.exec("reset role");
  await db.query("select set_config('test.uid', $1, false)", [user ?? ""]);
  await db.exec(`set role ${user ? "authenticated" : "anon"}`);
  try { return (await db.query<T>(q, params)).rows; } finally { await db.exec("reset role"); }
}

beforeAll(async () => {
  db = new PGlite();
  await db.exec(`
    create role anon nologin; create role authenticated nologin;
    create schema auth;
    create function auth.uid() returns text language sql stable as $$ select nullif(current_setting('test.uid', true), '') $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
  `);
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) await db.exec(readFileSync(join(dir, f), "utf8"));
}, 60_000);

describe("database: tenant isolation and sharing", () => {
  let orgA = "", orgB = "", asmA = "";

  it("creates a workspace per user through create_workspace", async () => {
    orgA = (await as<{ id: string }>("alice", "select public.create_workspace('Alice Co') as id"))[0].id;
    orgB = (await as<{ id: string }>("bob", "select public.create_workspace('Bob Co') as id"))[0].id;
    expect(orgA).not.toBe(orgB);
    expect(await as("alice", "select name from public.organizations")).toEqual([{ name: "Alice Co" }]);
    await expect(as(null, "select public.create_workspace('x')")).rejects.toThrow(/permission denied/);
  });

  it("only members see and write a workspace's assessments", async () => {
    asmA = (await as<{ id: string }>("alice", "insert into public.assessments (org_id, workflow_name, answers) values ($1, 'Triage', '{}') returning id", [orgA]))[0].id;
    expect(await as("bob", "select id from public.assessments")).toEqual([]);
    await expect(as("bob", "insert into public.assessments (org_id, workflow_name) values ($1, 'Sneaky')", [orgA])).rejects.toThrow(/row-level security/);
    const upd = await as("bob", "update public.assessments set workflow_name = 'pwned' where id = $1 returning id", [asmA]);
    expect(upd).toEqual([]);
    await expect(as(null, "select id from public.assessments")).rejects.toThrow(/permission denied/);
  });

  it("ranks evidence with full-text search, scoped by RLS", async () => {
    const doc = (await as<{ id: string }>("alice", "insert into public.evidence_documents (assessment_id, org_id, name, char_count) values ($1, $2, 'SOP', 100) returning id", [asmA, orgA]))[0].id;
    await as("alice", `insert into public.evidence_chunks (document_id, assessment_id, org_id, document_name, ordinal, text) values
      ($1, $2, $3, 'SOP', 0, 'The CMMS exports open work orders to a CSV file every night.'),
      ($1, $2, $3, 'SOP', 1, 'A supervisor approves every work order above five thousand dollars.')`, [doc, asmA, orgA]);
    const hits = await as<{ ordinal: number }>("alice", "select ordinal from public.search_evidence($1, 'supervisor approval of work orders', 5)", [asmA]);
    expect(hits[0].ordinal).toBe(1);
    expect(hits).toHaveLength(2);
    expect(await as("bob", "select * from public.search_evidence($1, 'supervisor', 5)", [asmA])).toEqual([]);
    expect(await as("alice", "select * from public.search_evidence($1, '', 5)", [asmA])).toEqual([]);
  });

  it("shares a completed brief by token and records a VP decision without an account", async () => {
    const token = "11111111-2222-4333-8444-555555555555";
    await as("alice", "update public.assessments set status = 'complete', verdict = 'Needs work', report = $2, share_token = $3 where id = $1",
      [asmA, JSON.stringify({ scores: { access: 5 }, verdictReasons: [], gapToGo: {}, pilotCharter: {}, critique: { risks: [] } }), token]);
    const brief = (await as<{ b: Record<string, unknown> }>(null, "select public.get_shared_brief($1) as b", [token]))[0].b;
    expect(brief).toMatchObject({ organization: "Alice Co", workflow: "Triage", verdict: "Needs work" });
    expect(brief).not.toHaveProperty("answers");
    await as(null, "select public.submit_vp_decision($1, 'approve', 'Pat VP', 'Go')", [token]);
    expect(await as("alice", "select decision, reviewer_name from public.vp_decisions")).toEqual([{ decision: "approve", reviewer_name: "Pat VP" }]);
    expect(await as("bob", "select * from public.vp_decisions")).toEqual([]);
    await expect(as(null, "select public.submit_vp_decision($1, 'approve', 'X')", ["00000000-0000-4000-8000-000000000000"])).rejects.toThrow(/link not found/);
    await expect(as(null, "select * from public.vp_decisions")).rejects.toThrow(/permission denied/);
    expect((await as<{ b: unknown }>(null, "select public.get_shared_brief($1) as b", ["00000000-0000-4000-8000-000000000000"]))[0].b).toBeNull();
  });

  it("revoking the token ends access", async () => {
    await as("alice", "update public.assessments set share_token = null where id = $1", [asmA]);
    expect((await as<{ b: unknown }>(null, "select public.get_shared_brief($1) as b", ["11111111-2222-4333-8444-555555555555"]))[0].b).toBeNull();
  });

  it("members cannot add themselves to another workspace", async () => {
    await expect(as("bob", "insert into public.memberships (org_id, user_id, role) values ($1, 'bob', 'owner')", [orgA])).rejects.toThrow(/permission denied/);
  });
});

describe("database: Textract quota and extraction metadata", () => {
  let orgA = "", orgB = "", asmA = "";
  it("sets up two workspaces", async () => {
    orgA = (await as<{ id: string }>("carol", "select public.create_workspace('Carol Co') as id"))[0].id;
    orgB = (await as<{ id: string }>("dave", "select public.create_workspace('Dave Co') as id"))[0].id;
    asmA = (await as<{ id: string }>("carol", "insert into public.assessments (org_id, workflow_name, answers) values ($1, 'Returns', '{}') returning id", [orgA]))[0].id;
    expect(orgB).toBeTruthy();
  });
  it("allows 20 Textract pages per workspace per 24 hours, then refuses", async () => {
    for (let i = 0; i < 20; i++) {
      const r = (await as<{ r: { allowed: boolean; used: number; reservation: string } }>("carol", "select public.reserve_textract_pages($1, 1) as r", [orgA]))[0].r;
      expect(r.allowed).toBe(true);
      expect(r.used).toBe(i + 1);
      await as("carol", "select public.settle_textract_pages($1, true)", [r.reservation]);
    }
    const r = (await as<{ r: { allowed: boolean; used: number; limit: number; scope: string } }>("carol", "select public.reserve_textract_pages($1, 1) as r", [orgA]))[0].r;
    expect(r).toEqual({ allowed: false, used: 20, limit: 20, scope: "workspace" });
    // A client cannot ask for a higher workspace limit than 20.
    const r2 = (await as<{ r: { allowed: boolean } }>("carol", "select public.reserve_textract_pages($1, 1, 10, 25) as r", [orgA]))[0].r;
    expect(r2.allowed).toBe(false);
  });
  it("does not count a reservation whose Textract call failed", async () => {
    await db.exec("reset role");
    await db.query("update public.textract_usage set created_at = now() - interval '25 hours' where org_id = $1", [orgA]);
    const r = (await as<{ r: { allowed: boolean; used: number; reservation: string } }>("carol", "select public.reserve_textract_pages($1, 1) as r", [orgA]))[0].r;
    expect(r).toMatchObject({ allowed: true, used: 1 });
    expect((await as<{ ok: boolean }>("carol", "select public.settle_textract_pages($1, false) as ok", [r.reservation]))[0].ok).toBe(true);
    // Settling twice does nothing.
    expect((await as<{ ok: boolean }>("carol", "select public.settle_textract_pages($1, true) as ok", [r.reservation]))[0].ok).toBe(false);
    const again = (await as<{ r: { allowed: boolean; used: number; reservation: string } }>("carol", "select public.reserve_textract_pages($1, 1) as r", [orgA]))[0].r;
    expect(again).toMatchObject({ allowed: true, used: 1 });
    await as("carol", "select public.settle_textract_pages($1, true)", [again.reservation]);
  });
  it("counts quota per workspace, and refuses non-members and anon", async () => {
    const r = (await as<{ r: { allowed: boolean; used: number; reservation: string } }>("dave", "select public.reserve_textract_pages($1, 1) as r", [orgB]))[0].r;
    expect(r).toMatchObject({ allowed: true, used: 1 });
    // Another workspace cannot release or settle this reservation.
    expect((await as<{ ok: boolean }>("carol", "select public.settle_textract_pages($1, false) as ok", [r.reservation]))[0].ok).toBe(false);
    await as("dave", "select public.settle_textract_pages($1, true)", [r.reservation]);
    await expect(as("dave", "select public.reserve_textract_pages($1, 1)", [orgA])).rejects.toThrow(/not a member/);
    await expect(as(null, "select public.reserve_textract_pages($1, 1)", [orgA])).rejects.toThrow(/permission denied/);
    await expect(as(null, "select public.settle_textract_pages($1, false)", [r.reservation])).rejects.toThrow(/permission denied/);
    expect(await as("dave", "select * from public.textract_usage where org_id = $1", [orgA])).toEqual([]);
    await expect(as("carol", "insert into public.textract_usage (org_id, pages) values ($1, 1)", [orgA])).rejects.toThrow(/permission denied/);
  });
  it("frees the workspace quota after 24 hours", async () => {
    await db.exec("reset role");
    await db.query("update public.textract_usage set created_at = now() - interval '25 hours'");
    const r = (await as<{ r: { allowed: boolean; used: number; reservation: string } }>("carol", "select public.reserve_textract_pages($1, 1) as r", [orgA]))[0].r;
    expect(r).toMatchObject({ allowed: true, used: 1 });
    await as("carol", "select public.settle_textract_pages($1, true)", [r.reservation]);
  });
  it("caps the whole app at 1,000 Textract pages per rolling 30 days across workspaces", async () => {
    await db.exec("reset role");
    await db.query("update public.textract_usage set created_at = now() - interval '31 days'");
    // 1,000 succeeded pages over the last 30 days, spread over both workspaces and on earlier days.
    await db.query("insert into public.textract_usage (org_id, pages, status, created_at) select $1, 1, 'succeeded', now() - interval '3 days' from generate_series(1, 500)", [orgA]);
    await db.query("insert into public.textract_usage (org_id, pages, status, created_at) select $1, 1, 'succeeded', now() - interval '10 days' from generate_series(1, 500)", [orgB]);
    // Released and stale-pending rows do not count.
    await db.query("insert into public.textract_usage (org_id, pages, status) values ($1, 3, 'released'), ($1, 3, 'pending')", [orgB]);
    await db.query("update public.textract_usage set created_at = now() - interval '6 minutes' where status = 'pending'");
    const blocked = (await as<{ r: { allowed: boolean; used: number; limit: number; scope: string } }>("dave", "select public.reserve_textract_pages($1, 1) as r", [orgB]))[0].r;
    expect(blocked).toEqual({ allowed: false, used: 1000, limit: 1000, scope: "global" });
    // A client cannot raise the global cap.
    const blocked2 = (await as<{ r: { allowed: boolean } }>("carol", "select public.reserve_textract_pages($1, 1, 5, 1000) as r", [orgA]))[0].r;
    expect(blocked2.allowed).toBe(false);
    // Once the oldest pages leave the 30-day window, new pages are allowed again.
    await db.exec("reset role");
    await db.query("update public.textract_usage set created_at = now() - interval '31 days' where org_id = $1 and created_at < now() - interval '9 days'", [orgB]);
    const ok = (await as<{ r: { allowed: boolean; globalUsed: number } }>("dave", "select public.reserve_textract_pages($1, 1) as r", [orgB]))[0].r;
    expect(ok).toMatchObject({ allowed: true, globalUsed: 501 });
  });
  it("stores how a document was extracted, defaulting to plain text", async () => {
    await as("carol", "insert into public.evidence_documents (assessment_id, org_id, name, char_count, extractor, page_count, extract_cost_usd) values ($1, $2, 'scan.png', 80, 'amazon-textract', 1, 0.0015)", [asmA, orgA]);
    await as("carol", "insert into public.evidence_documents (assessment_id, org_id, name, char_count) values ($1, $2, 'notes.txt', 80)", [asmA, orgA]);
    const rows = await as<{ name: string; extractor: string }>("carol", "select name, extractor from public.evidence_documents where assessment_id = $1 order by name", [asmA]);
    expect(rows).toEqual([{ name: "notes.txt", extractor: "plain-text" }, { name: "scan.png", extractor: "amazon-textract" }]);
    await expect(as("carol", "insert into public.evidence_documents (assessment_id, org_id, name, char_count, extractor) values ($1, $2, 'x', 8, 'made-up')", [asmA, orgA])).rejects.toThrow(/check constraint/);
  });
});


describe("database: guardrail pack tenant isolation", () => {
  let orgA = "", orgB = "", asmA = "", packA = "";

  it("sets up two workspaces for guardrail checks", async () => {
    orgA = (await as<{ id: string }>("erin", "select public.create_workspace('Erin Co') as id"))[0].id;
    orgB = (await as<{ id: string }>("frank", "select public.create_workspace('Frank Co') as id"))[0].id;
    asmA = (await as<{ id: string }>("erin", "insert into public.assessments (org_id, workflow_name, answers) values ($1, 'Guardrail', '{}') returning id", [orgA]))[0].id;
    expect(orgB).toBeTruthy();
  });

  it("lets a member insert a pack and rules, and hides them from another workspace", async () => {
    packA = (await as<{ id: string }>("erin",
      "insert into public.guardrail_packs (org_id, assessment_id, version, status, source_hash, pack_hash) values ($1, $2, 1, 'draft', 's', 'p') returning id",
      [orgA, asmA]))[0].id;
    await as("erin",
      "insert into public.guardrail_rules (org_id, pack_id, rule_key, type, params, effect, source_sentence, document_name, extracted_by, review_status) values ($1, $2, 'rk1', 'amount_threshold', '{}'::jsonb, 'Needs approval', 'A supervisor approves orders above 100 dollars.', 'sop.md', 'parser', 'proposed')",
      [orgA, packA]);
    await as("erin",
      "insert into public.guardrail_tests (org_id, pack_id, rule_key, name, action, expected, origin) values ($1, $2, 'rk1', 'under', '{}'::jsonb, 'Allow', 'generated')",
      [orgA, packA]);
    await as("erin",
      "insert into public.guardrail_checks (org_id, pack_id, proposed_by, action, final_decision, fired) values ($1, $2, 'sandbox', '{}'::jsonb, 'Allow', '[]'::jsonb)",
      [orgA, packA]);

    expect(await as("erin", "select id from public.guardrail_packs")).toHaveLength(1);
    expect(await as("erin", "select id from public.guardrail_rules")).toHaveLength(1);
    expect(await as("erin", "select id from public.guardrail_tests")).toHaveLength(1);
    expect(await as("erin", "select id from public.guardrail_checks")).toHaveLength(1);

    expect(await as("frank", "select id from public.guardrail_packs")).toEqual([]);
    expect(await as("frank", "select id from public.guardrail_rules")).toEqual([]);
    expect(await as("frank", "select id from public.guardrail_tests")).toEqual([]);
    expect(await as("frank", "select id from public.guardrail_checks")).toEqual([]);
  });

  it("refuses writes from another workspace and from anon", async () => {
    await expect(as("frank",
      "insert into public.guardrail_packs (org_id, assessment_id, version, status, source_hash, pack_hash) values ($1, $2, 2, 'draft', 's', 'p')",
      [orgA, asmA])).rejects.toThrow();
    await expect(as(null,
      "insert into public.guardrail_packs (org_id, assessment_id, version, status, source_hash, pack_hash) values ($1, $2, 3, 'draft', 's', 'p')",
      [orgA, asmA])).rejects.toThrow();
    await expect(as("frank",
      "insert into public.guardrail_rules (org_id, pack_id, rule_key, type, params, effect, source_sentence, document_name, extracted_by, review_status) values ($1, $2, 'rk2', 'prohibition', '{}'::jsonb, 'Block', 'x', 'sop.md', 'parser', 'proposed')",
      [orgA, packA])).rejects.toThrow();
  });
});
