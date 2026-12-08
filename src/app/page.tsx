import Link from "next/link";

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="container">
          <div className="eyebrow">For operations and AI-transformation leads</div>
          <h1>Know if a workflow is ready for an AI agent before you fund the pilot.</h1>
          <p>Answer 15 questions about one workflow and add your SOPs. ResonanceForge scores readiness with a fixed rubric, shows the cheapest path to a go, checks your answers against your own documents, and writes a 30-day pilot charter your VP can approve from a link.</p>
          <div className="row" style={{ marginTop: 24 }}>
            <Link className="btn btn-primary" href="/demo">Run the live demo, no sign-up</Link>
            <Link className="btn btn-ghost" href="/login?mode=signup">Create a workspace</Link>
          </div>
        </div>
      </section>
      <section className="section"><div className="container">
        <h2>The problem</h2>
        <p className="muted" style={{ maxWidth: 760 }}>The first question a VP asks about an agent pilot is "is this workflow actually ready, and what breaks if we try?" Today that answer takes weeks of meetings and ends in a slide built on gut feel. Teams fund pilots that stall on access, security review or ownership, problems that were visible on day one.</p>
        <div className="grid grid-3" style={{ marginTop: 20 }}>
          <div className="card"><h3>Scores you can defend</h3><p className="muted">ACCESS, ADAPT and ADOPT come from a fixed 15-question rubric and hard-stop rules in code. The AI explains the scores and cannot change them.</p></div>
          <div className="card"><h3>Cheapest path to a go</h3><p className="muted">An optimizer finds the smallest set of improvements that flips the verdict to "Ready for pilot", weighted by effort. Drag any answer to see it recompute.</p></div>
          <div className="card"><h3>Claim check</h3><p className="muted">Upload SOPs and IT notes. Agents cite them, and flag answers your own documents contradict. Citations to anything the agent was not shown are removed.</p></div>
          <div className="card"><h3>VP sign-off link</h3><p className="muted">Share a read-only brief. Your sponsor approves the pilot or asks for changes without creating an account. Every decision is recorded.</p></div>
          <div className="card"><h3>Run ledger</h3><p className="muted">Each agent call shows tokens, time and estimated Bedrock cost, so you know what an assessment costs before you scale it.</p></div>
          <div className="card"><h3>Private by workspace</h3><p className="muted">Workspaces are isolated by Postgres row level security. The database, not app code, decides who sees which row.</p></div>
        </div>
      </div></section>
      <section className="section" style={{ paddingTop: 0 }}><div className="container">
        <h2>How it works</h2>
        <ol className="muted" style={{ lineHeight: 1.8 }}>
          <li>Describe one workflow and the systems it touches.</li>
          <li>Answer 15 questions; watch the scores and verdict update as you go.</li>
          <li>Add SOPs or IT notes (text or Markdown).</li>
          <li>Four agents on Amazon Bedrock explain, design, plan and critique, streamed step by step.</li>
          <li>Share the brief with your sponsor for a decision.</li>
        </ol>
      </div></section>
    </>
  );
}
