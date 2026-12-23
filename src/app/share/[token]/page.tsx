"use client";
import { use, useEffect, useState } from "react";
import { ScoreBar, VerdictBadge } from "@/components/ui";
import { DecisionCard } from "@/components/DecisionCard";
import { ExecutiveBrief, PrintButton } from "@/components/ExecutiveBrief";
import { backend, backendConfigured } from "@/lib/backend/browser";
import { DIMENSION_LABEL, describeMove } from "@/lib/rubric";
import type { Report } from "@/lib/agents/pipeline";

type Brief = {
  organization: string; workflow: string; verdict: string; scores: Report["scores"]; verdictReasons: string[];
  gapToGo: Report["gapToGo"]; pilotCharter: Report["pilotCharter"]; risks: Report["critique"]["risks"];
  decisions: { decision: string; reviewer: string; note: string; at: string }[];
};

export default function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const valid = backendConfigured() && /^[0-9a-f-]{36}$/i.test(token);
  const [brief, setBrief] = useState<Brief | null | undefined>(valid ? undefined : null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  useEffect(() => {
    if (!valid) return;
    let live = true;
    backend().rpc("get_shared_brief", { p_token: token }).then(({ data, error }) => {
      if (!live) return;
      if (error) setError("Couldn't load this brief. Try again in a moment.");
      setBrief((data as Brief | null) ?? null);
    });
    return () => { live = false; };
  }, [token, valid, version]);

  async function decide(e: React.FormEvent<HTMLFormElement>, decision: "approve" | "changes") {
    e.preventDefault();
    const form = (e.currentTarget.closest("form") ?? e.currentTarget) as HTMLFormElement;
    const f = new FormData(form);
    const reviewer = String(f.get("reviewer")).trim();
    if (reviewer.length < 2) return setError("Add your name so the team knows who decided.");
    const { error } = await backend().rpc("submit_vp_decision", { p_token: token, p_decision: decision, p_reviewer: reviewer, p_note: String(f.get("note") ?? "") });
    if (error) return setError(error.message.includes("limit") ? "This brief has reached its decision limit." : "Couldn't record your decision. Try again.");
    setSent(true); setError(""); setVersion((v) => v + 1);
  }

  if (brief === undefined) return <div className="container section muted">Loading…</div>;
  if (brief === null) return <div className="container section"><p className="alert">This link is not valid or sharing was turned off.</p></div>;
  return (
    <div className="container section" style={{ maxWidth: 900 }}>
      <div className="eyebrow screen-report" style={{ color: "var(--navy-700)" }}>Pilot decision requested · {brief.organization}</div>
      <div className="row screen-report" style={{ justifyContent: "space-between" }}><h1>{brief.workflow}</h1><VerdictBadge verdict={brief.verdict} /></div>
      <div className="row no-print" style={{ margin: "8px 0 16px" }}><PrintButton /></div>
      <ExecutiveBrief b={{ organization: brief.organization, workflow: brief.workflow, verdict: brief.verdict as Report["verdict"], scores: brief.scores, verdictReasons: brief.verdictReasons, gapToGo: brief.gapToGo, pilotCharter: brief.pilotCharter, risks: brief.risks, decisions: brief.decisions }} />
      <div className="screen-report grid">
      <DecisionCard id="decision" verdict={brief.verdict as Report["verdict"]} gapToGo={brief.gapToGo} reasons={brief.verdictReasons} score={brief.scores.mean} />
      <div className="card grid">
        <ScoreBar label={DIMENSION_LABEL.access} value={brief.scores.access} />
        <ScoreBar label={DIMENSION_LABEL.adapt} value={brief.scores.adapt} />
        <ScoreBar label={DIMENSION_LABEL.adopt} value={brief.scores.adopt} />
        <ul className="small">{brief.verdictReasons.map((r) => <li key={r}>{r}</li>)}</ul>
      </div>
      <div className="grid grid-2" style={{ marginTop: 16 }}>
        <div className="card"><h3>Pilot charter</h3><p>{brief.pilotCharter.objective}</p><ol className="small">{brief.pilotCharter.weeks.map((w) => <li key={w.week}>{w.focus}</li>)}</ol><p className="small"><b>Stop early if:</b> {brief.pilotCharter.killCriteria.join("; ")}</p></div>
        <div className="card"><h3>Before a go</h3>{brief.gapToGo.alreadyReady ? <p>No blockers.</p> : <ul className="small">{brief.gapToGo.moves.map((m) => <li key={m.questionId}>{describeMove(m)}</li>)}</ul>}<h3>Top risks</h3><ul className="small">{brief.risks.map((r) => <li key={r.risk}>{r.risk}</li>)}</ul></div>
      </div>
      <form className="card" style={{ marginTop: 16 }} onSubmit={(e) => decide(e, "approve")}>
        <h3>Your decision</h3>
        {sent ? <p className="notice" role="status">Recorded. The team can see it in their workspace.</p> : <>
          <div className="field"><label htmlFor="reviewer">Your name</label><input id="reviewer" name="reviewer" type="text" required maxLength={80} /></div>
          <div className="field"><label htmlFor="note">Note (optional)</label><textarea id="note" name="note" maxLength={1000} /></div>
          <div className="row"><button className="btn btn-primary" type="submit">Approve the pilot</button><button className="btn btn-ghost" type="button" onClick={(e) => decide(e as unknown as React.FormEvent<HTMLFormElement>, "changes")}>Request changes</button></div>
        </>}
        {error && <p className="alert" role="alert" style={{ marginTop: 12 }}>{error}</p>}
      </form>
      {brief.decisions.length > 0 && <div className="card" style={{ marginTop: 16 }}><h3>Decisions so far</h3>{brief.decisions.map((d) => <p key={d.at} className="small"><b>{d.decision === "approve" ? "Approved" : "Changes requested"}</b> by {d.reviewer} · {new Date(d.at).toLocaleString()}</p>)}</div>}
    </div>
    </div>
  );
}
