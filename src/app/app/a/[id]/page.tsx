"use client";
import { use, useEffect, useState } from "react";
import { Gate } from "@/components/Gate";
import { ReportView } from "@/components/ReportView";
import { RunTimeline } from "@/components/RunTimeline";
import { useRunStream } from "@/components/useRunStream";
import { WhatIf } from "@/components/WhatIf";
import { accessToken, backend } from "@/lib/backend/browser";
import type { Report } from "@/lib/agents/pipeline";
import { validateAnswers } from "@/lib/rubric";

type Row = { id: string; workflow_name: string; status: string; answers: unknown; report: Report | null; share_token: string | null };
type Doc = { id: string; name: string; char_count: number; extractor: string; page_count: number | null; extract_cost_usd: number | string };
type Decision = { decision: string; reviewer_name: string; note: string; created_at: string };

function docLabel(d: Doc): string {
  const pages = d.page_count ?? 1;
  const cost = Number(d.extract_cost_usd ?? 0);
  if (d.extractor === "amazon-textract") return "Extracted with Amazon Textract (" + pages + (pages === 1 ? " page" : " pages") + ", ~$" + cost.toFixed(4) + ")";
  if (d.extractor === "embedded-pdf-text") return "Extracted embedded PDF text (" + pages + (pages === 1 ? " page" : " pages") + ", $0)";
  return "Plain text upload ($0)";
}

function Assessment({ id }: { id: string }) {
  const [row, setRow] = useState<Row | null | undefined>(undefined);
  const [decisions, setDecisions] = useState<Decision[]>([]);
  const [docs, setDocs] = useState<Doc[]>([]);
  const [msg, setMsg] = useState("");
  const run = useRunStream();
  const { setReport } = run;

  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    (async () => {
      const { data, error } = await backend().from("assessments").select("id, workflow_name, status, answers, report, share_token").eq("id", id).maybeSingle();
      const d = await backend().from("vp_decisions").select("decision, reviewer_name, note, created_at").eq("assessment_id", id).order("created_at", { ascending: false });
      const docs = await backend().from("evidence_documents").select("id, name, char_count, extractor, page_count, extract_cost_usd").eq("assessment_id", id).order("created_at");
      return { data: data as Row | null, error, decisions: d.error ? [] : (d.data as Decision[]), docs: docs.error ? [] : (docs.data as Doc[]) };
    })().then(({ data, error, decisions, docs }) => {
      if (!live) return;
      if (error) { setMsg(error.message); setRow(null); return; }
      setRow(data);
      setDecisions(decisions);
      setDocs(docs);
      if (data?.report) setReport(data.report);
    });
    return () => { live = false; };
  }, [id, version, setReport]);

  async function startRun() {
    const token = await accessToken();
    if (!token) { setMsg("Your session ended. Sign in again."); return; }
    await run.start(`/api/assessments/${id}/run`, { authorization: `Bearer ${token}` });
    setVersion((v) => v + 1);
  }

  async function share() {
    const token = crypto.randomUUID();
    const { error } = await backend().from("assessments").update({ share_token: token }).eq("id", id).select("id");
    if (error) return setMsg(error.message);
    setRow((r) => (r ? { ...r, share_token: token } : r));
  }
  async function unshare() {
    const { error } = await backend().from("assessments").update({ share_token: null }).eq("id", id).select("id");
    if (error) return setMsg(error.message);
    setRow((r) => (r ? { ...r, share_token: null } : r));
  }

  if (row === undefined) return <div className="container section muted">Loading…</div>;
  if (row === null) return <div className="container section"><p className="alert">Assessment not found, or you are not in its workspace.</p></div>;
  const v = validateAnswers(row.answers);
  const shareUrl = row.share_token ? `${location.origin}/share/${row.share_token}` : "";

  return (
    <div className="container section">
      <h1 className="screen-report" style={{ marginTop: 0 }}>{row.workflow_name}</h1>
      <div className="row screen-report" style={{ marginBottom: 16 }}>
        <button className="btn btn-primary" onClick={startRun} disabled={run.running || row.status === "running"}>{run.running ? "Running…" : run.report ? "Run again" : "Run the four agents"}</button>
        {run.report && <button className="btn btn-ghost no-print" onClick={() => window.print()}>Print / save executive brief (PDF)</button>}
        {run.report && (row.share_token
          ? <><input readOnly value={shareUrl} aria-label="Share link" style={{ maxWidth: 420 }} onFocus={(e) => e.currentTarget.select()} /><button className="btn btn-ghost" onClick={unshare}>Stop sharing</button></>
          : <button className="btn btn-dark" onClick={share}>Get VP sign-off link</button>)}
      </div>
      {msg && <p className="alert screen-report" role="alert">{msg}</p>}
      {(run.running || Object.values(run.steps).some((s) => s.status !== "idle")) && <RunTimeline steps={run.steps} />}
      {run.error && <p className="alert" role="alert" style={{ marginTop: 16 }}>{run.error}</p>}
      {decisions.length > 0 && (
        <div className="card screen-report" style={{ margin: "16px 0" }}><h3>Sponsor decisions</h3>
          {decisions.map((d) => <p key={d.created_at}><b>{d.decision === "approve" ? "Approved" : "Changes requested"}</b> by {d.reviewer_name} · {new Date(d.created_at).toLocaleString()}{d.note ? <><br /><span className="muted">{d.note}</span></> : null}</p>)}
        </div>
      )}
      {run.report && <div style={{ marginTop: 24 }}><ReportView assist={{ assessmentId: id }} whatIfId={v.ok ? "what-if" : undefined} report={run.report} decisions={decisions.map((d) => ({ decision: d.decision, reviewer: d.reviewer_name, note: d.note, at: d.created_at }))} /></div>}
      {docs.length > 0 && (
        <div className="card no-print" style={{ marginTop: 16 }}><h3>Documents used as evidence</h3>
          <ul className="small">{docs.map((d) => <li key={d.id}>{d.name} · {d.char_count.toLocaleString()} chars · <b>{docLabel(d)}</b></li>)}</ul>
        </div>
      )}
      {v.ok && <div className="screen-report"><h2 id="what-if" style={{ marginTop: 40 }}>What if…</h2><WhatIf initial={v.answers} /></div>}
    </div>
  );
}

export default function AssessmentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Gate>{() => <Assessment id={id} />}</Gate>;
}
