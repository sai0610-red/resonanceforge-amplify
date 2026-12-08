"use client";
import { ReportView } from "@/components/ReportView";
import { RunTimeline } from "@/components/RunTimeline";
import { useRunStream } from "@/components/useRunStream";
import { WhatIf } from "@/components/WhatIf";
import { DEMO_ANSWERS, DEMO_CONTEXT } from "@/lib/demo/redRiver";

export default function DemoPage() {
  const { steps, report, error, running, start } = useRunStream();
  return (
    <div className="container section">
      <div className="eyebrow" style={{ color: "var(--navy-700)" }}>Live demo</div>
      <h1 style={{ marginTop: 4 }}>{DEMO_CONTEXT.workflowName}</h1>
      <p className="muted">{DEMO_CONTEXT.workflowDescription}</p>
      <p className="notice small">Red River Components is a fictional company. This demo runs the real pipeline, rubric and citation checks with scripted model replies, so it is free and always available. Signed-in workspaces call Amazon Bedrock.</p>
      <div className="row" style={{ margin: "16px 0" }}>
        <button className="btn btn-primary" onClick={() => start("/api/demo/run")} disabled={running}>{running ? "Running…" : report ? "Run again" : "Run the assessment"}</button>
      </div>
      <RunTimeline steps={steps} />
      {error && <p className="alert" role="alert" style={{ marginTop: 16 }}>{error}</p>}
      {report && <div style={{ marginTop: 24 }}><ReportView report={report} /></div>}
      <h2 style={{ marginTop: 40 }}>Try it: change an answer</h2>
      <p className="muted">The scores, verdict gate and path to a go are plain code, so they recompute instantly.</p>
      <WhatIf initial={DEMO_ANSWERS} />
    </div>
  );
}
