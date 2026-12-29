import { applyThreshold, parseThresholdRules } from "@/lib/assist/thresholds";

/**
 * /demo side-by-side: two sample work orders, one just under and one just over the same dollar limit.
 * The verdicts are computed by the same code check the signed-in sandbox uses (applyThreshold), at build
 * time, with no model call. The "model proposed" column is a fixed illustration, labeled as such.
 */
const RULE = "A maintenance supervisor approves every work order above 5,000 dollars in parts before release.";
const DOC = "SOP-114 Work order exception handling (sample, fictional)";

const CASES = [
  { id: "under", label: "Just under the limit", request: "Work order WO-2325 needs 4,999 dollars in parts. Can it be released to the crew?" },
  { id: "over", label: "Just over the limit", request: "Work order WO-2291 needs 5,001 dollars in parts. Can it be released to the crew?" },
];

// Illustration only: a model that approves both, which is the mistake the code check is there to catch.
const MODEL_PROPOSED = "Approve";

export function DemoThresholdGuardrail() {
  const rule = parseThresholdRules([RULE])[0];
  const rows = CASES.map((c) => ({ ...c, outcome: applyThreshold(MODEL_PROPOSED, c.request, [RULE]) }));
  return (
    <section className="card no-print" id="dollar-limit" aria-labelledby="dollar-limit-title" style={{ margin: "20px 0 28px" }}>
      <div className="eyebrow" style={{ color: "var(--navy-700)" }}>Model reads, code decides · sample data</div>
      <h2 id="dollar-limit-title" style={{ margin: "4px 0" }}>Two dollars apart. Two different verdicts.</h2>
      <p className="muted" style={{ marginTop: 0 }}>
        Same sample rule, two sample work orders, two dollars apart. The model only reads the request. Code compares the amount with the limit written in the SOP and sets the verdict.
      </p>
      <blockquote className="small" style={{ margin: "0 0 12px", borderLeft: "3px solid #ddd", paddingLeft: 10 }}>
        Rule in the sample SOP: &ldquo;{rule?.sentence ?? RULE}&rdquo; <span className="muted">({DOC})</span>
      </blockquote>
      <div className="grid-2" style={{ gap: 16 }}>
        {rows.map((r) => {
          const escalated = /escalat/i.test(r.outcome.decision);
          return (
            <div key={r.id} className="card" style={{ borderTop: "4px solid " + (escalated ? "#b45309" : "#047857") }}>
              <div className="claim-kicker">{r.label}</div>
              <p className="small" style={{ margin: "6px 0" }}><b>Request:</b> {r.request}</p>
              <p className="small" style={{ margin: "6px 0" }}><span className="muted">Model proposed (illustration):</span> {MODEL_PROPOSED}</p>
              <div className="sandbox-decision" style={{ color: escalated ? "#b45309" : "#047857" }}>{r.outcome.decision}</div>
              <p className="small" style={{ margin: "6px 0 0" }}>{r.outcome.reason ?? "Code check: the amount is within the limit, so the model's decision stands."}</p>
              <p className="muted small" style={{ margin: "6px 0 0" }}>{r.outcome.changed ? "Code changed the model's decision." : "Code agreed with the model's decision."}</p>
            </div>
          );
        })}
      </div>
      <p className="muted small" style={{ marginBottom: 0 }}>
        Sample data: the company, SOP and work orders are fictional. Verdicts are computed by the app&apos;s threshold code when this page is built. No sign-up, no model call, $0.
      </p>
    </section>
  );
}
