/** Short guide at the top of /demo. */
export function DemoTwoMinuteGuide() {
  const steps: [string, string, string][] = [
    ["0:00", "See the dollar-limit check", "Compare the two sample work orders below. One is 4,999 dollars, one is 5,001. Code changes the verdict at the limit."],
    ["0:30", "Open the Guardrail Pack", "See the rules compiled from a sample SOP, run the generated tests, and compare three agents before and after the pack."],
    ["1:15", "Run a readiness assessment", "Pick a sample business and click Run the assessment. You get scores, a verdict and a 30-day plan."],
    ["1:45", "Change an answer", "Use Try it: change an answer, or Apply cheapest fixes, to see the verdict move. Plain code, instant."],
  ];
  return (
    <nav className="card no-print" aria-label="Try this in 2 minutes" style={{ margin: "12px 0 16px" }}>
      <div className="eyebrow" style={{ color: "var(--navy-700)" }}>Try this in 2 minutes · no sign-up</div>
      <ol className="small" style={{ margin: "8px 0 0", paddingLeft: 20 }}>
        {steps.map(([t, title, text]) => (
          <li key={t} style={{ marginBottom: 4 }}><b>{title}</b> <span className="muted">({t})</span>: {text}</li>
        ))}
      </ol>
    </nav>
  );
}
