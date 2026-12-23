import Link from "next/link";
import { HeroPreview } from "@/components/HeroPreview";
import { Reveal } from "@/components/Reveal";

const STEPS = [
  { n: "1", title: "Answer 15 plain-English questions", text: "Pick one piece of day-to-day work. Each question describes how things are today, from \"not in place\" to \"fully in place\"." },
  { n: "2", title: "Drop in any PDF or checklist photo", text: "Add SOPs, notes, PDFs or a photo of a checklist. Amazon Textract reads scans; PDFs with text are read for free." },
  { n: "3", title: "Get a Go / No-Go brief and a VP sign-off link", text: "A plain answer, what to fix first, a 30-day trial plan, and a link your sponsor can approve without an account." },
];

const FEATURES = [
  { title: "Scores set by code, not by the AI", text: "Three readiness dimensions, Data & systems (ACCESS), Process & team (ADAPT) and Safety & ownership (ADOPT), come from a fixed checklist and rules in code. The same answers always give the same score. The AI explains; it cannot change it.", span: "bento-wide" },
  { title: "Evidence claim check", text: "Your documents are searched and cited. When an answer looks better than the documents support, the report shows both side by side.", span: "" },
  { title: "Cheapest path to Go", text: "It finds the smallest set of improvements, weighted by effort, that makes the work ready for a trial. Apply them and watch the answer change.", span: "" },
  { title: "Cost and audit ledger", text: "Every AI call records tokens, time and estimated cost. A scanned page read by Amazon Textract is labeled with its page count and cost, and usage is capped per workspace and across the app.", span: "bento-wide" },
];

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <div className="eyebrow">For any business, big or small, technical or not</div>
            <h1>Should you fund an AI project for this work? Get a clear answer before you spend.</h1>
            <p>Pick one piece of day-to-day work, answer 15 plain-English questions and add your process documents. ResonanceForge tells you in plain words whether the work is ready for AI, what to fix first, and writes a 30-day trial plan your manager or VP can approve from a link.</p>
            <div className="row hero-ctas">
              <Link className="btn btn-primary btn-lg" href="/demo">Try interactive demo, no sign-in</Link>
              <Link className="btn btn-ghost btn-lg" href="/login?mode=signup">Create free workspace</Link>
            </div>
            <ul className="hero-points" aria-label="Highlights">
              <li>Plain-English Yes / Not yet</li>
              <li>Checked against your documents</li>
              <li>Printable one-page brief</li>
            </ul>
          </div>
          <HeroPreview />
        </div>
      </section>

      <section className="section"><div className="container">
        <Reveal><div className="section-head"><div className="eyebrow" style={{ color: "var(--navy-700)" }}>How it works</div><h2>From question to decision in three steps</h2></div></Reveal>
        <ol className="journey">
          {STEPS.map((s, i) => (
            <Reveal as="li" key={s.n} delay={i * 120} className="journey-step">
              <div className="journey-n">{s.n}</div>
              <h3>{s.title}</h3>
              <p className="muted">{s.text}</p>
            </Reveal>
          ))}
        </ol>
      </div></section>

      <section className="section section-tint"><div className="container">
        <Reveal><div className="section-head"><div className="eyebrow" style={{ color: "var(--navy-700)" }}>Why teams trust the answer</div><h2>Built so the result holds up in front of a VP</h2></div></Reveal>
        <div className="bento">
          {FEATURES.map((f, i) => (
            <Reveal key={f.title} delay={i * 90} className={`card bento-card ${f.span}`}>
              <h3>{f.title}</h3>
              <p className="muted">{f.text}</p>
            </Reveal>
          ))}
        </div>
      </div></section>

      <section className="section"><div className="container">
        <Reveal><div className="section-head"><div className="eyebrow" style={{ color: "var(--navy-700)" }}>The problem</div><h2>Most pilots stall on problems that were visible on day one</h2></div></Reveal>
        <div className="grid grid-3">
          {[
            ["Missing access to systems", "No API or clean data from the system of record."],
            ["No security approval path", "Nobody knows who reviews an AI tool, or how."],
            ["Nobody owns the tool", "No named owner, no sponsor, no way to stop early."],
          ].map(([t, d], i) => (
            <Reveal key={t} delay={i * 90} className="card problem-card"><h3>{t}</h3><p className="muted">{d}</p></Reveal>
          ))}
        </div>
        <Reveal delay={120}>
          <p className="muted" style={{ maxWidth: 760, marginTop: 20 }}>Before paying for an AI pilot, the person who signs off asks: is this work actually ready, and what could go wrong? Today that answer often takes weeks of meetings and ends in a slide deck built on gut feeling. ResonanceForge turns it into a short, repeatable check for one workflow.</p>
        </Reveal>
      </div></section>

      <section className="section" style={{ paddingTop: 0 }}><div className="container">
        <Reveal className="cta-band">
          <div>
            <h2>See it on a sample business</h2>
            <p>Three fictional examples: manufacturing, supply chain and finance, and healthcare administration. No sign-in needed.</p>
          </div>
          <div className="row">
            <Link className="btn btn-primary btn-lg" href="/demo">Open the demo</Link>
            <Link className="btn btn-ghost btn-lg" href="/login?mode=signup">Create free workspace</Link>
          </div>
        </Reveal>
        <Reveal delay={80} className="trust-row">
          <span><b>Private by workspace.</b> Postgres row level security decides who can see each row.</span>
          <span><b>Built on AWS Amplify Gen 3</b> with Amazon Bedrock and Amazon Textract.</span>
        </Reveal>
      </div></section>
    </>
  );
}
