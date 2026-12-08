/**
 * The 15-question ACCESS / ADAPT / ADOPT readiness rubric.
 * Every answer is an integer 1-5. Scoring, the verdict and the gap-to-go plan are
 * pure functions of these answers, so an LLM never decides a score.
 */
export type Dimension = "access" | "adapt" | "adopt";
export const DIMENSIONS: readonly Dimension[] = ["access", "adapt", "adopt"] as const;

export const DIMENSION_LABEL: Record<Dimension, string> = {
  access: "ACCESS · data and systems",
  adapt: "ADAPT · strategy, people, budget",
  adopt: "ADOPT · security, evals, ownership",
};

export interface Question {
  id: string;
  dimension: Dimension;
  shortLabel: string;
  prompt: string;
  options: readonly [string, string, string, string, string];
  gapHint: string;
  /** Relative effort to raise this answer by one step (1 = days, 5 = quarters). Drives the gap-to-go planner. */
  effortPerStep: 1 | 2 | 3 | 4 | 5;
}

export const QUESTIONS: readonly Question[] = [
  { id: "access_data_quality", dimension: "access", shortLabel: "Data quality", effortPerStep: 4,
    prompt: "How trustworthy is the data this workflow's agent would read?",
    options: ["Conflicting or undocumented", "Frequent manual cleanup", "Usable with known caveats", "Mostly clean, owners documented", "Lineage and SLAs in place"],
    gapHint: "Fix completeness and ownership of the source data before an agent relies on it." },
  { id: "access_unified_apis", dimension: "access", shortLabel: "System APIs", effortPerStep: 5,
    prompt: "Can the core systems in this workflow be reached through documented APIs?",
    options: ["Screens, files and tribal knowledge", "A few APIs, many one-off scripts", "Key systems have APIs", "Integration layer covers most systems", "Governed, versioned APIs"],
    gapHint: "Expose a stable API or integration layer for the systems the agent must read and write." },
  { id: "access_pii_governance", dimension: "access", shortLabel: "Data governance", effortPerStep: 3,
    prompt: "How mature are access controls and PII rules for AI use of this data?",
    options: ["No controls", "Policies exist, rarely enforced", "Classification started", "Roles, masking and audit for most data", "Continuous compliance with AI data policy"],
    gapHint: "Classify sensitive fields and set access and retention rules before an agent touches them." },
  { id: "access_latency_freshness", dimension: "access", shortLabel: "Data freshness", effortPerStep: 3,
    prompt: "Is the data fresh enough for the decisions the agent would make?",
    options: ["Days-old batches", "Mostly overnight", "Mixed streams and batches", "Near real time where it matters", "Real time with freshness SLOs"],
    gapHint: "Close the gap between batch feeds and the freshness the decision needs." },
  { id: "access_integrations", dimension: "access", shortLabel: "Tool integrations", effortPerStep: 4,
    prompt: "How reliable are connectors to the tools the agent must call (ERP, CMMS, CRM, tickets)?",
    options: ["Manual hand-offs only", "Brittle scripts for 1-2 systems", "Working for some named systems", "Solid for most primary systems", "Monitored, with retries"],
    gapHint: "Build reliable connectors to the named systems so the agent can act, not just advise." },
  { id: "adapt_ai_strategy", dimension: "adapt", shortLabel: "AI strategy", effortPerStep: 2,
    prompt: "Is there an AI strategy tied to business outcomes, with this workflow on it?",
    options: ["None", "Ideas, no priorities", "Draft, low alignment", "Published, pilots prioritized", "Roadmap with KPIs leadership tracks"],
    gapHint: "Tie the pilot to one named business outcome leadership already tracks." },
  { id: "adapt_talent_partners", dimension: "adapt", shortLabel: "Talent / partners", effortPerStep: 4,
    prompt: "Who would design and run the agent system?",
    options: ["Nobody", "One enthusiast", "Small team or partner for pilots", "Cross-functional squad", "Platform and domain team"],
    gapHint: "Name the builders and operators, in-house or partner, before the pilot starts." },
  { id: "adapt_change_management", dimension: "adapt", shortLabel: "Change management", effortPerStep: 2,
    prompt: "How do new workflows usually get adopted by the people who do the work?",
    options: ["Tools dropped on teams", "Training after pushback", "Some playbooks", "Structured change plans", "Change office with adoption metrics"],
    gapHint: "Plan training, a feedback loop and role changes for the people the agent will assist." },
  { id: "adapt_exec_sponsorship", dimension: "adapt", shortLabel: "Executive sponsor", effortPerStep: 1,
    prompt: "Is there an executive who will sponsor and unblock this pilot?",
    options: ["No sponsor", "Aware, not deciding", "Named, little bandwidth", "Active, regular steering", "Accountable at C-level"],
    gapHint: "Get a named sponsor who can unblock budget, data access and cross-team decisions." },
  { id: "adapt_pilot_budget", dimension: "adapt", shortLabel: "Pilot budget", effortPerStep: 2,
    prompt: "Is budget set aside for a time-boxed pilot (people, infrastructure, model spend)?",
    options: ["None", "Wish list", "Small discretionary spend", "Approved, scoped budget", "Funded program"],
    gapHint: "Ring-fence a small, time-boxed budget with a go/no-go gate at the end." },
  { id: "adopt_security_compliance", dimension: "adopt", shortLabel: "Security review", effortPerStep: 3,
    prompt: "Is there a path through security and compliance review for LLM workloads?",
    options: ["Blocked", "Unclear, would stall", "Slow exception process", "Checklist with review SLA", "Pre-approved patterns"],
    gapHint: "Agree an LLM security checklist and review path before production traffic." },
  { id: "adopt_observability", dimension: "adopt", shortLabel: "Observability", effortPerStep: 3,
    prompt: "Could you trace, measure and alert on the agent's actions and cost?",
    options: ["Black box", "Basic app logs", "Metrics for one service", "Tracing and dashboards", "Cost, latency and quality signals"],
    gapHint: "Add tracing and cost and latency dashboards so failures are visible." },
  { id: "adopt_human_in_loop", dimension: "adopt", shortLabel: "Human review", effortPerStep: 2,
    prompt: "Are human review and escalation defined for high-impact agent actions?",
    options: ["Fully unsupervised", "Whoever is around", "Review queue, no SLA", "Defined review gates", "SLAs, audit and override playbooks"],
    gapHint: "Define who approves high-impact actions, how fast, and how to override." },
  { id: "adopt_eval_testing", dimension: "adopt", shortLabel: "Evals", effortPerStep: 2,
    prompt: "Do you test AI output quality (golden sets, regression checks)?",
    options: ["Ship and hope", "Spot checks", "Some manual cases", "Golden sets for key flows", "Quality gates in CI"],
    gapHint: "Write a golden set of real cases and re-run it on every change." },
  { id: "adopt_production_ownership", dimension: "adopt", shortLabel: "Production owner", effortPerStep: 1,
    prompt: "Which team will own the agent in production (on-call, runbooks)?",
    options: ["Nobody", "A vendor, temporarily", "Informally, one squad", "Named product and platform owners", "RACI, on-call and runbooks"],
    gapHint: "Name the owning team, on-call and runbook before calling it production." },
] as const;

export const QUESTION_BY_ID: ReadonlyMap<string, Question> = new Map(QUESTIONS.map((q) => [q.id, q]));

export type Answers = Record<string, number>;

export function validateAnswers(answers: unknown): { ok: true; answers: Answers } | { ok: false; missing: string[]; invalid: string[] } {
  const missing: string[] = [];
  const invalid: string[] = [];
  const out: Answers = {};
  const src = (answers && typeof answers === "object" ? answers : {}) as Record<string, unknown>;
  for (const q of QUESTIONS) {
    const v = src[q.id];
    if (v === undefined || v === null) missing.push(q.id);
    else if (typeof v !== "number" || !Number.isInteger(v) || v < 1 || v > 5) invalid.push(q.id);
    else out[q.id] = v;
  }
  return missing.length || invalid.length ? { ok: false, missing, invalid } : { ok: true, answers: out };
}
