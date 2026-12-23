"use client";
import { STEP_LABEL, type StepName } from "./useRunStream";

export function RunTimeline({ steps }: { steps: Record<StepName, { status: string; detail?: string }> }) {
  return (
    <ol className="steps screen-report" aria-live="polite">
      {(Object.keys(STEP_LABEL) as StepName[]).map((k) => (
        <li key={k}>
          <span className={`dot ${steps[k].status === "started" ? "run" : steps[k].status === "done" ? "done" : ""}`} aria-hidden />
          <span>{STEP_LABEL[k]}{steps[k].detail ? <span className="muted small"> · {steps[k].detail}</span> : null}</span>
          <span className="sr-only">{steps[k].status}</span>
        </li>
      ))}
    </ol>
  );
}
