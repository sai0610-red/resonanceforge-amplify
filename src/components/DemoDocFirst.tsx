"use client";
import { useState } from "react";
import { demoAutoAudit } from "@/lib/demo/assistDemo";
import { demoTemplate } from "@/lib/demo/templates";
import { QUESTION_BY_ID } from "@/lib/rubric";

/** /demo preview of the doc-first auto-audit. Prebuilt from the fictional sample documents; no model call, $0. */
export function DemoDocFirst({ templateId }: { templateId: string }) {
  const [open, setOpen] = useState(false);
  const t = demoTemplate(templateId);
  const rows = demoAutoAudit(t.id);
  const covered = rows.filter((r) => r.fromDocument).length;
  return (
    <div className="card docfirst-preview no-print">
      <div className="docfirst-banner">
        <div>
          <div className="eyebrow" style={{ color: "var(--navy-700)" }}>Doc-first · 30 seconds</div>
          <h3 style={{ margin: "4px 0" }}>See how Doc-First Auto-Audit works</h3>
          <p className="muted small" style={{ margin: 0 }}>In a workspace, upload 1 to 3 documents and click <b>Auto-fill readiness check</b>. The assistant proposes an answer and a one-sentence reason for each of the 15 questions, and you review them before running. Below: how {t.company.replace(" (fictional)", "")}&apos;s sample documents would pre-fill them.</p>
        </div>
        <button type="button" className="btn btn-dark" aria-expanded={open} aria-controls="docfirst-drawer" onClick={() => setOpen((o) => !o)}>{open ? "Hide sample" : "Show sample"}</button>
      </div>
      {open && (
        <div id="docfirst-drawer" className="docfirst-drawer">
          <div className="docfirst-docs">
            <div className="claim-kicker">Uploaded sample documents</div>
            {t.documents.map((d) => (
              <details key={d.name} className="cite-card"><summary>{d.name}</summary><p className="small" style={{ whiteSpace: "pre-wrap" }}>{d.text}</p></details>
            ))}
            <p className="muted small">{covered} of 15 answers point to a specific line in these documents. The rest use the sample team&apos;s answers for this fictional business. Prebuilt preview · $0.</p>
          </div>
          <div className="table-wrap">
            <table className="docfirst-table">
              <thead><tr><th>#</th><th>Question</th><th>Pre-filled</th><th>Why</th></tr></thead>
              <tbody>
                {rows.map((r, i) => {
                  const q = QUESTION_BY_ID.get(r.id);
                  return <tr key={r.id}><td>{i + 1}</td><td>{q?.shortLabel ?? r.id}</td><td className="num"><b>{r.answer}</b>/5</td><td className="small">{r.fromDocument ? r.reason : <>Uses the sample team&apos;s answer for this question. <span className="pill">please review</span></>}</td></tr>;
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
