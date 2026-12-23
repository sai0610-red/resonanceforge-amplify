"use client";
import { useState } from "react";
import { PrintButton } from "@/components/ExecutiveBrief";
import { ReportView } from "@/components/ReportView";
import { RunTimeline } from "@/components/RunTimeline";
import { useRunStream } from "@/components/useRunStream";
import { WhatIf } from "@/components/WhatIf";
import { DEMO_TEMPLATES, demoTemplate } from "@/lib/demo/templates";

export default function DemoPage() {
  const { steps, report, error, running, start, setReport } = useRunStream();
  const [templateId, setTemplateId] = useState(DEMO_TEMPLATES[0].id);
  const [ranId, setRanId] = useState(DEMO_TEMPLATES[0].id);
  const t = demoTemplate(templateId);
  const ran = demoTemplate(ranId);

  function pick(id: string) {
    if (running) return;
    setTemplateId(id);
    setRanId(id);
    setReport(null);
  }

  return (
    <div className="container section">
      <div className="eyebrow screen-report" style={{ color: "var(--navy-700)" }}>Live demo · no sign-up · free to run</div>
      <h1 className="screen-report" style={{ marginTop: 4 }}>Should this work use an AI assistant? Try it on a sample business.</h1>
      <p className="muted screen-report">Pick one of three sample businesses from everyday operations. Each runs the same 15 questions, scoring, document check and report that a real workspace uses. Works for small, mid-size and large organizations.</p>
      <div className="template-grid no-print" role="group" aria-label="Sample business">
        {DEMO_TEMPLATES.map((x) => (
          <button type="button" key={x.id} className="template" aria-pressed={x.id === templateId} onClick={() => pick(x.id)}>
            <span className="muted small">{x.industry} · fictional</span>
            <b>{x.company}</b>
            <span className="small">{x.blurb}</span>
          </button>
        ))}
      </div>
      <h2 className="screen-report" style={{ marginBottom: 4 }}>{t.context.workflowName}</h2>
      <p className="muted screen-report">{t.context.workflowDescription}</p>
      <p className="notice small screen-report">{t.company} is a fictional company. This demo runs the real pipeline, rubric and citation checks with scripted model replies, so it is free and always available. Signed-in workspaces call Amazon Bedrock.{t.id === "healthcare" ? " This sample uses no patient information." : ""}</p>
      <div className="row no-print" style={{ margin: "16px 0" }}>
        <button className="btn btn-primary" onClick={() => { setRanId(templateId); start(`/api/demo/run?template=${encodeURIComponent(templateId)}`); }} disabled={running}>{running ? "Running…" : report ? "Run again" : "Run the assessment"}</button>
        {report && <PrintButton />}
      </div>
      <RunTimeline steps={steps} />
      {error && <p className="alert screen-report" role="alert" style={{ marginTop: 16 }}>{error}</p>}
      {report && <div style={{ marginTop: 24 }}><ReportView report={report} /></div>}
      <div className="no-print">
        <h2 style={{ marginTop: 40 }}>Try it: change an answer</h2>
        <p className="muted">The scores, verdict and list of fixes are plain code, so they update instantly. No AI is called.</p>
        <WhatIf key={ran.id} initial={ran.answers} />
      </div>
    </div>
  );
}
