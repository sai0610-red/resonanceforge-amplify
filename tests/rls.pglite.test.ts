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
