/** AI assist quota (phase 6) on in-process Postgres with the real migrations. */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";

const dir = join(__dirname, "..", "migrations");
let db: PGlite;
type R = { allowed: boolean; scope?: string; used: number; limit: number; reservation?: string };

async function as<T = Record<string, unknown>>(user: string | null, q: string, params: unknown[] = []): Promise<T[]> {
  await db.exec("reset role");
  await db.query("select set_config('test.uid', $1, false)", [user ?? ""]);
  await db.exec(`set role ${user ? "authenticated" : "anon"}`);
  try { return (await db.query<T>(q, params)).rows; } finally { await db.exec("reset role"); }
}
const reserve = async (user: string, org: string, f: string) => (await as<{ r: R }>(user, "select public.reserve_ai_assist($1, $2) as r", [org, f]))[0].r;
const settle = async (user: string, id: string, ok: boolean) => (await as<{ ok: boolean }>(user, "select public.settle_ai_assist($1, $2) as ok", [id, ok]))[0].ok;

let orgA = "", orgB = "";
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
  orgA = (await as<{ id: string }>("erin", "select public.create_workspace('Erin Co') as id"))[0].id;
  orgB = (await as<{ id: string }>("finn", "select public.create_workspace('Finn Co') as id"))[0].id;
}, 60_000);

describe("database: AI assist quota", () => {
  it("allows 40 sandbox tests per workspace per 24 hours, then refuses", async () => {
    for (let i = 1; i <= 40; i++) {
      const r = await reserve("erin", orgA, "sandbox");
      expect(r).toMatchObject({ allowed: true, used: i, limit: 40 });
      expect(await settle("erin", r.reservation!, true)).toBe(true);
    }
    expect(await reserve("erin", orgA, "sandbox")).toMatchObject({ allowed: false, scope: "workspace", limit: 40 });
  });
  it("limits auto-audit to 20 and fix kit to 12 per day, counted separately", async () => {
    for (let i = 0; i < 20; i++) { const r = await reserve("erin", orgA, "auto_audit"); expect(r.allowed).toBe(true); await settle("erin", r.reservation!, true); }
    expect((await reserve("erin", orgA, "auto_audit")).allowed).toBe(false);
    for (let i = 0; i < 12; i++) { const r = await reserve("erin", orgA, "fix_kit"); expect(r.allowed).toBe(true); await settle("erin", r.reservation!, true); }
    expect((await reserve("erin", orgA, "fix_kit")).allowed).toBe(false);
  });
  it("does not count a failed call", async () => {
    const r = await reserve("finn", orgB, "fix_kit");
    expect(r).toMatchObject({ allowed: true, used: 1 });
    await settle("finn", r.reservation!, false);
    expect(await reserve("finn", orgB, "fix_kit")).toMatchObject({ allowed: true, used: 1 });
  });
  it("refuses non-members, anon and unknown features; isolates workspaces", async () => {
    await expect(reserve("finn", orgA, "sandbox")).rejects.toThrow(/not a member|member/);
    await expect(as(null, "select public.reserve_ai_assist($1, 'sandbox')", [orgA])).rejects.toThrow(/permission denied/);
    await expect(reserve("erin", orgA, "other")).rejects.toThrow();
    expect(await as("finn", "select * from public.ai_assist_usage where org_id = $1", [orgA])).toEqual([]);
    await expect(as("erin", "insert into public.ai_assist_usage (org_id, feature) values ($1, 'sandbox')", [orgA])).rejects.toThrow(/permission denied/);
  });
  it("another workspace cannot settle a reservation", async () => {
    const r = await reserve("finn", orgB, "auto_audit");
    expect(await settle("erin", r.reservation!, false)).toBe(false);
  });
  it("caps the whole app at 3,000 assist calls per rolling 30 days", async () => {
    await db.exec("reset role");
    await db.query("insert into public.ai_assist_usage (org_id, feature, status, created_by) select $1, 'sandbox', 'succeeded', 'seed' from generate_series(1, 3000)", [orgB]);
    expect(await reserve("finn", orgB, "auto_audit")).toMatchObject({ allowed: false, scope: "global", limit: 3000 });
  });
});
