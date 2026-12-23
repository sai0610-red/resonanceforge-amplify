"use client";
import { useState } from "react";
import { CopyButton, downloadText } from "./CopyButton";
import { demoFixKit } from "@/lib/demo/assistDemo";
import type { FixKitArtifact } from "@/lib/assist/schemas";
import { accessToken } from "@/lib/backend/browser";

export function FixKitPanel({ assessmentId, templateId }: { assessmentId?: string; templateId?: string }) {
  const demo = !assessmentId;
  const [items, setItems] = useState<FixKitArtifact[] | null>(demo ? demoFixKit(templateId ?? "") : null);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [meta, setMeta] = useState<{ inputTokens: number; outputTokens: number; cost: number } | null>(null);

  async function build() {
    setError(""); setBusy(true);
    try {
      const token = await accessToken();
      if (!token) throw new Error("Your session ended. Sign in again.");
      const res = await fetch(`/api/assessments/${assessmentId}/fix-kit`, { method: "POST", headers: { authorization: `Bearer ${token}` } });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "The fix kit did not finish.");
      setItems(data.artifacts as FixKitArtifact[]);
      setActive(0);
      setMeta({ inputTokens: data.usage?.inputTokens ?? 0, outputTokens: data.usage?.outputTokens ?? 0, cost: data.estimatedCostUsd ?? 0 });
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }

  const cur = items?.[active];
  return (
    <div className="fixkit">
      <h3 style={{ marginTop: 8 }}>Instant Fix Kit: we wrote the missing docs for you</h3>
      <p className="muted small">Three drafts built from this report and your documents: a cleaned-up procedure, an IT / security access request, and a 30-day pilot checklist. Review them and fill in anything marked [fill in] before you use them.{demo ? " This demo shows prebuilt drafts for the sample business, at $0." : " Building the kit is one Amazon Bedrock call, counted against this workspace's daily limit (3 per day)."}</p>
      {!items && (
        <div className="row"><button type="button" className="btn btn-primary" onClick={build} disabled={busy}>{busy ? "Writing your fix kit…" : "Build my fix kit"}</button></div>
      )}
      {error && <p className="alert" role="alert">{error}</p>}
      {items && cur && (
        <>
          <div className="fixkit-list" role="tablist" aria-label="Fix kit documents">
            {items.map((a, i) => (
              <button key={a.key} type="button" role="tab" aria-selected={i === active} className={`fixkit-item${i === active ? " active" : ""}`} onClick={() => setActive(i)}>
                <span className="fixkit-num">{i + 1}</span>{a.title}
              </button>
            ))}
          </div>
          <div className="fixkit-doc" role="tabpanel">
            <div className="row fixkit-actions" style={{ justifyContent: "space-between" }}>
              <b>{cur.title}</b>
              <span className="row">
                <CopyButton text={cur.markdown} label="Copy" />
                <button type="button" className="btn btn-dark btn-sm" onClick={() => downloadText(cur.filename, cur.markdown)}>Download (.md)</button>
              </span>
            </div>
            <pre className="fixkit-md">{cur.markdown}</pre>
          </div>
          <p className="muted small">{demo ? "Demo: prebuilt drafts for the fictional sample business · 0 model calls · $0.00000" : meta ? `Amazon Bedrock Nova Lite · ${meta.inputTokens} in / ${meta.outputTokens} out tokens · estimated $${meta.cost.toFixed(5)}` : ""}</p>
          {!demo && <button type="button" className="btn btn-ghost btn-sm" onClick={build} disabled={busy}>{busy ? "Writing…" : "Rebuild fix kit"}</button>}
        </>
      )}
    </div>
  );
}
