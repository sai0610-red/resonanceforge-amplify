import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const dir = join(__dirname, "..", "migrations");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const sql = files.map((f) => readFileSync(join(dir, f), "utf8")).join("\n");

describe("migrations (static checks for the Amplify Gen 3 rules)", () => {
  it("are named <14-digit timestamp>_<description>.sql", () => {
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) expect(f).toMatch(/^\d{14}_[a-z0-9_]+\.sql$/);
  });
  const tables = [...sql.matchAll(/create table public\.(\w+)/g)].map((m) => m[1]);
  it.each(tables)("public.%s enables RLS, has a policy and a grant", (t) => {
    expect(sql).toMatch(new RegExp(`alter table public\\.${t} enable row level security`));
    expect(sql).toMatch(new RegExp(`create policy "[^"]+" on public\\.${t} `));
    expect(sql).toMatch(new RegExp(`grant [^;]+ on public\\.${t} to authenticated`));
  });
  it("never opens private data with USING (true) or grants tables to anon", () => {
    expect(sql).not.toMatch(/using\s*\(\s*true\s*\)/i);
    expect(sql).not.toMatch(/on public\.\w+ to anon/i);
    expect(sql).not.toMatch(/disable row level security/i);
  });
  it("pins search_path on every SECURITY DEFINER function", () => {
    const definers = [...sql.matchAll(/create function[\s\S]*?\$\$/g)].map((m) => m[0]).filter((f) => /security definer/.test(f));
    expect(definers.length).toBeGreaterThan(0);
    for (const f of definers) expect(f).toMatch(/set search_path = ''/);
  });
  it("revokes default EXECUTE from PUBLIC on every function", () => {
    const fns = [...sql.matchAll(/create function ((?:public|private)\.\w+)\(/g)].map((m) => m[1]);
    for (const fn of fns) expect(sql).toMatch(new RegExp(`revoke [^;]*on function ${fn.replace(".", "\\.")}\\([^)]*\\) from public`));
  });
});
