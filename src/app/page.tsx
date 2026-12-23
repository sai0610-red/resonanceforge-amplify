import Link from "next/link";

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="container">
          <div className="eyebrow">For any business, big or small, technical or not</div>
          <h1>Should you fund an AI project for this work? Get a clear answer before you spend.</h1>
          <p>Pick one piece of day-to-day work, answer 15 plain-English questions and add your process documents, PDFs or photos of checklists. ResonanceForge tells you in plain words whether the work is ready for AI, what to fix first, and writes a 30-day trial plan your manager or VP can approve from a link. Useful for manufacturers, logistics and finance teams, clinics and admin offices, shops and service businesses alike.</p>
          <div className="row" style={{ marginTop: 24 }}>
            <Link className="btn btn-primary" href="/demo">Try the live demo, no sign-up</Link>
            <Link className="btn btn-ghost" href="/login?mode=signup">Create a workspace</Link>
          </div>
        </div>
      </section>
      <section className="section"><div className="container">
        <h2>The problem</h2>
        <p className="muted" style={{ maxWidth: 760 }}>Before paying for an AI pilot, the person who signs off asks: is this work actually ready, and what could go wrong? Today that answer often takes weeks of meetings and ends in a slide deck built on gut feeling. Pilots then stall on missing access to systems, security approval or nobody owning the tool, problems that were visible on day one.</p>
        <div className="grid grid-3" style={{ marginTop: 20 }}>
          <div className="card"><h3>A plain answer: yes, or not yet</h3><p className="muted">Every report opens with &quot;Should we fund this AI project now?&quot; and the two or three things to fix first, so anyone can understand it in seconds.</p></div>
          <div className="card"><h3>Scores you can defend</h3><p className="muted">Three readiness dimensions, Data &amp; systems (ACCESS), Process &amp; team (ADAPT) and Safety &amp; ownership (ADOPT), come from a fixed 15-question checklist and rules in code. The AI explains the scores and cannot change them.</p></div>
          <div className="card"><h3>What to fix first</h3><p className="muted">It finds the smallest set of improvements that makes the work ready for a trial, weighted by effort. Move any answer to see the result change instantly.</p></div>
          <div className="card"><h3>Checked against your documents</h3><p className="muted">Upload process documents, PDFs or photos of checklists. Amazon Textract reads scans, and the AI cites your documents and flags answers they contradict.</p></div>
          <div className="card"><h3>Sign-off link and printable brief</h3><p className="muted">Share a read-only brief. Your sponsor approves the trial or asks for changes without creating an account. Print or save a one-page executive brief as a PDF.</p></div>
          <div className="card"><h3>Private to your workspace</h3><p className="muted">Each workspace is kept separate by Postgres row level security. The database, not app code, decides who can see which row.</p></div>
        </div>
      </div></section>
      <section className="section" style={{ paddingTop: 0 }}><div className="container">
        <h2>How it works</h2>
        <ol className="muted" style={{ lineHeight: 1.8 }}>
          <li>Describe one piece of work and the tools it uses.</li>
          <li>Answer 15 plain-English questions; watch the scores and verdict update as you go.</li>
          <li>Add process documents: text, PDF, or a photo or scan (PNG, JPEG).</li>
          <li>Four AI agents on Amazon Bedrock explain, design, plan and review, shown step by step.</li>
          <li>Share the brief with your sponsor for a decision, or print it.</li>
        </ol>
      </div></section>
    </>
  );
}
