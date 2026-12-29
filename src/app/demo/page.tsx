"use client";
import { useState } from "react";
import { PrintButton } from "@/components/ExecutiveBrief";
import { ReportView } from "@/components/ReportView";
import { RunTimeline } from "@/components/RunTimeline";
import { useRunStream } from "@/components/useRunStream";
import { WhatIf } from "@/components/WhatIf";
import { VerdictBadge } from "@/components/ui";
import { decideVerdict } from "@/lib/rubric";
import { DEMO_TEMPLATES, demoTemplate } from "@/lib/demo/templates";
import { DemoDocFirst } from "@/components/DemoDocFirst";
import { GuardrailPackPanel } from "@/components/GuardrailPackPanel";
import { DemoThresholdGuardrail } from "@/components/DemoThresholdGuardrail";
import { DemoTwoMinuteGuide } from "@/components/DemoTwoMinuteGuide";

const INDUSTRY_ICON: Record<string, string> = {
  manufacturing: "M3 21V10l6 3.5V10l6 3.5V6h3l1 15H3zm3-3h2v-2H6v2zm4 0h2v-2h-2v2zm4 0h2v-2h-2v2z",
  logistics: "M2 6h12v9h2.2l1.6-3H21l1 3v3h-2a2 2 0 0 1-4 0H9a2 2 0 0 1-4 0H2V6zm15 6.5L15.9 15H20l-.8-2.5H17zM7 17.2a.9.9 0 1 0 0 1.8.9.9 0 0 0 0-1.8zm11 0a.9.9 0 1 0 0 1.8.9.9 0 0 0 0-1.8z",
  healthcare: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6V3z",
};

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
    <div className="container section demo-page">
      <div className="eyebrow screen-report" style={{ color: "var(--navy-700)" }}>Live demo · no sign-up · free to run</div>
      <h1 className="screen-report" style={{ marginTop: 4 }}>Your SOP already says who may approve what. We compile it into a guardrail any AI agent must pass.</h1>
      <p className="muted screen-report">Start with the Guardrail Pack below — no sign-up, no model call. Then scroll for the readiness assessment on the same sample businesses.</p>
      <DemoTwoMinuteGuide />
      <DemoThresholdGuardrail />
      <GuardrailPackPanel initialTemplate={templateId} />
      <h2 className="screen-report" style={{ marginTop: 48 }}>Also try: should this work use an AI assistant?</h2>
      <p className="muted screen-report">Pick one of three sample businesses from everyday operations. Each runs the same 15 questions, scoring, document check and report that a real workspace uses.</p>
      <div className="template-grid no-print" role="group" aria-label="Sample business">
        {DEMO_TEMPLATES.map((x) => {
          const v = decideVerdict(x.answers);
          return (
            <button type="button" key={x.id} className="template" aria-pressed={x.id === templateId} onClick={() => pick(x.id)}>
              <span className="template-top">
                <span className="template-icon" aria-hidden><svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d={INDUSTRY_ICON[x.id] ?? INDUSTRY_ICON.manufacturing} /></svg></span>
                <span className="muted small">{x.industry} · fictional</span>
              </span>
              <b>{x.company}</b>
              <span className="small">{x.blurb}</span>
              <span className="template-foot"><VerdictBadge verdict={v.verdict} /><span className="muted small num">{v.scores.mean.toFixed(1)}/10</span></span>
            </button>
          );
        })}
      </div>
      <h2 className="screen-report" style={{ marginBottom: 4 }}>{t.context.workflowName}</h2>
      <p className="muted screen-report">{t.context.workflowDescription}</p>
      <p className="notice small screen-report">{t.company} is a fictional company. This demo runs the real pipeline, rubric and citation checks with scripted model replies, so it is free and always available. Signed-in workspaces call Amazon Bedrock.{t.id === "healthcare" ? " This sample uses no patient information." : ""}</p>
      <DemoDocFirst key={templateId} templateId={templateId} />
      <div className="row no-print" style={{ margin: "16px 0" }}>
        <button className="btn btn-primary" onClick={() => { setRanId(templateId); start(`/api/demo/run?template=${encodeURIComponent(templateId)}`); }} disabled={running}>{running ? "Running…" : report ? "Run again" : "Run the assessment"}</button>
        {report && <PrintButton />}
      </div>
      <RunTimeline steps={steps} />
      {error && <p className="alert screen-report" role="alert" style={{ marginTop: 16 }}>{error}</p>}
      {report && <div className="report-enter" style={{ marginTop: 24 }}><ReportView key={ranId} report={report} whatIfId="what-if" assist={{ templateId: ranId }} /></div>}
      <div className="no-print whatif-section">
        <h2 id="what-if" style={{ marginTop: 40 }}>Try it: change an answer</h2>
        <p className="muted">The scores, verdict and list of fixes are plain code, so they update instantly. No AI is called. Try <b>Apply cheapest fixes</b> to see what it takes to reach &quot;Ready for pilot&quot;.</p>
        <WhatIf key={ran.id} initial={ran.answers} />
      </div>
    </div>
  );
}
