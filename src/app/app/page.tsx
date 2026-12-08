"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Gate } from "@/components/Gate";
import { VerdictBadge } from "@/components/ui";
import { backend, friendlyError } from "@/lib/backend/browser";

type Org = { id: string; name: string };
type Row = { id: string; workflow_name: string; status: string; verdict: string | null; created_at: string };

function Workspace() {
  const [orgs, setOrgs] = useState<Org[] | null>(null);
  const [orgId, setOrgId] = useState<string>("");
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState("");

  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    backend().from("organizations").select("id, name").order("created_at").then(({ data, error }) => {
      if (!live) return;
      if (error) { setError(error.message); setOrgs([]); return; }
      setOrgs(data as Org[]);
      setOrgId((cur) => cur || (data as Org[])[0]?.id || "");
    });
    return () => { live = false; };
  }, [version]);

  useEffect(() => {
    if (!orgId) return;
    backend().from("assessments").select("id, workflow_name, status, verdict, created_at").eq("org_id", orgId).order("created_at", { ascending: false }).limit(50)
      .then(({ data, error }) => (error ? setError(error.message) : setRows(data as Row[])));
  }, [orgId]);

  async function createOrg(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name")).trim();
    if (name.length < 2) return setError("Name the workspace (2+ characters).");
    const { data, error } = await backend().rpc("create_workspace", { p_name: name });
    if (error) return setError(friendlyError(error));
    setOrgId(String(data));
    setVersion((v) => v + 1);
  }

  async function signOut() { await backend().auth.signOut(); location.href = "/"; }

  if (orgs === null) return <div className="container section muted">Loading workspaces…</div>;
  return (
    <div className="container section">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <h1 style={{ margin: 0 }}>Workspace</h1>
        <div className="row">
          {orgs.length > 0 && <select aria-label="Workspace" value={orgId} onChange={(e) => setOrgId(e.target.value)} style={{ width: "auto" }}>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>}
          <button className="btn btn-ghost" onClick={signOut}>Sign out</button>
        </div>
      </div>
      {error && <p className="alert" role="alert">{error}</p>}
      {orgs.length === 0 ? (
        <form className="card" onSubmit={createOrg} style={{ maxWidth: 480, marginTop: 20 }}>
          <h3>Create your first workspace</h3>
          <div className="field"><label htmlFor="name">Company or team name</label><input id="name" name="name" type="text" required /></div>
          <button className="btn btn-primary" type="submit">Create workspace</button>
        </form>
      ) : (
        <>
          <div className="row" style={{ margin: "20px 0" }}><Link className="btn btn-primary" href={`/app/new?org=${orgId}`}>New assessment</Link></div>
          {rows.length === 0 ? <p className="muted">No assessments yet. Start with one workflow your team does every day.</p> : (
            <div className="card"><table><thead><tr><th>Workflow</th><th>Status</th><th>Verdict</th><th>Created</th></tr></thead>
              <tbody>{rows.map((r) => <tr key={r.id}><td><Link href={`/app/a/${r.id}`}>{r.workflow_name}</Link></td><td>{r.status}</td><td>{r.verdict ? <VerdictBadge verdict={r.verdict} /> : "—"}</td><td>{new Date(r.created_at).toLocaleDateString()}</td></tr>)}</tbody></table></div>
          )}
        </>
      )}
    </div>
  );
}

export default function AppHome() { return <Gate>{() => <Workspace />}</Gate>; }
