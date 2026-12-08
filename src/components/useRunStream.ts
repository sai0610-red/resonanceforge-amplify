"use client";
import { useCallback, useState } from "react";
import type { Report } from "@/lib/agents/pipeline";

export type StepName = "rubric" | "diagnostician" | "architect" | "pilot_planner" | "critic";
export const STEP_LABEL: Record<StepName, string> = {
  rubric: "Rubric: scores, verdict gate, gap-to-go plan (code, no AI)",
  diagnostician: "Diagnostician: explains scores, checks claims against your documents",
  architect: "Architect: smallest safe agent design",
  pilot_planner: "Pilot Planner: 30-day charter a VP can sign",
  critic: "Critic: what breaks first; may lower the verdict, never raise it",
};
type StepState = Record<StepName, { status: "idle" | "started" | "done"; detail?: string }>;
const initial = (): StepState => ({ rubric: { status: "idle" }, diagnostician: { status: "idle" }, architect: { status: "idle" }, pilot_planner: { status: "idle" }, critic: { status: "idle" } });

/** POST to a run endpoint and follow its NDJSON event stream. */
export function useRunStream() {
  const [steps, setSteps] = useState<StepState>(initial);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  const start = useCallback(async (url: string, headers: Record<string, string> = {}) => {
    setSteps(initial()); setReport(null); setError(null); setRunning(true);
    try {
      const res = await fetch(url, { method: "POST", headers });
      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error ?? `Request failed (${res.status}).`);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let nl;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl); buf = buf.slice(nl + 1);
          if (!line.trim()) continue;
          const ev = JSON.parse(line);
          if (ev.type === "step") setSteps((s) => ({ ...s, [ev.step]: { status: ev.status, detail: ev.detail } }));
          else if (ev.type === "report") setReport(ev.report);
          else if (ev.type === "error") setError(ev.message);
        }
      }
    } catch (e) {
      setError(e instanceof TypeError ? "Can't reach the server. Check your connection and try again." : (e as Error).message);
    } finally { setRunning(false); }
  }, []);

  return { steps, report, error, running, start, setReport };
}
