/**
 * The 15-question ACCESS / ADAPT / ADOPT readiness rubric.
 * Every answer is an integer 1-5. Scoring, the verdict and the gap-to-go plan are
 * pure functions of these answers, so an LLM never decides a score.
 */
export type Dimension = "access" | "adapt" | "adopt";
export const DIMENSIONS: readonly Dimension[] = ["access", "adapt", "adopt"] as const;

export const DIMENSION_LABEL: Record<Dimension, string> = {
  access: "Data & systems (ACCESS)",
  adapt: "Process & team (ADAPT)",
  adopt: "Safety & ownership (ADOPT)",
};

/** One plain-English line per readiness dimension, for people who have never run an AI project. */
export const DIMENSION_PLAIN: Record<Dimension, string> = {
  access: "Can an AI assistant get to the information and tools this work needs?",
  adapt: "Do you have the plan, people, sponsor and budget to try it?",
  adopt: "Can you run it safely, check its work, and say who owns it?",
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
    prompt: "Can you trust the information this work relies on (records, lists, files)?",
    options: ["Often conflicting or not written down", "Needs frequent manual clean-up", "Usable, with known problems", "Mostly clean, and someone owns it", "Clean, owned, and checked regularly"],
    gapHint: "Fix completeness and ownership of the source data before an agent relies on it." },
  { id: "access_unified_apis", dimension: "access", shortLabel: "System APIs", effortPerStep: 5,
    prompt: "Can software connect to the systems this work uses, or do people copy things by hand between screens and files?",
    options: ["Only through screens, files and know-how in people's heads", "A few connections, many one-off fixes", "The key systems can be connected", "Most systems are connected in one place", "Connections are managed and kept up to date"],
    gapHint: "Expose a stable API or integration layer for the systems the agent must read and write." },
  { id: "access_pii_governance", dimension: "access", shortLabel: "Data governance", effortPerStep: 3,
    prompt: "Are there clear rules for who can see private or sensitive information (customer, patient or employee details) if AI is used?",
    options: ["No rules", "Rules exist but are rarely followed", "We have started marking sensitive information", "Access roles, hiding sensitive fields and audit logs for most data", "Rules are checked continuously, including for AI use"],
    gapHint: "Classify sensitive fields and set access and retention rules before an agent touches them." },
  { id: "access_latency_freshness", dimension: "access", shortLabel: "Data freshness", effortPerStep: 3,
    prompt: "Is the information up to date enough for the decisions this work needs?",
    options: ["Often days old", "Mostly updated overnight", "Some live, some overnight", "Close to live where it matters", "Live, with agreed freshness targets"],
    gapHint: "Close the gap between batch feeds and the freshness the decision needs." },
  { id: "access_integrations", dimension: "access", shortLabel: "Tool integrations", effortPerStep: 4,
    prompt: "How reliable are the links between the tools this work uses (for example accounting, scheduling, customer or ticket systems)?",
    options: ["Everything is handed over by people", "Fragile scripts for 1-2 systems", "Working for some of the main systems", "Solid for most of the main systems", "Watched for failures, and retried automatically"],
    gapHint: "Build reliable connectors to the named systems so the agent can act, not just advise." },
  { id: "adapt_ai_strategy", dimension: "adapt", shortLabel: "AI strategy", effortPerStep: 2,
    prompt: "Does your business have an AI plan tied to real goals, and is this piece of work part of it?",
    options: ["No plan", "Ideas, but no priorities", "A draft that does not match the goals well", "A written plan with priority pilots", "A roadmap with measures leadership tracks"],
    gapHint: "Tie the pilot to one named business outcome leadership already tracks." },
  { id: "adapt_talent_partners", dimension: "adapt", shortLabel: "Talent / partners", effortPerStep: 4,
    prompt: "Who would design and run the agent system?",
    options: ["Nobody", "One interested person", "A small team or an outside partner for pilots", "A team from several departments", "A dedicated technology and business team"],
    gapHint: "Name the builders and operators, in-house or partner, before the pilot starts." },
  { id: "adapt_change_management", dimension: "adapt", shortLabel: "Change management", effortPerStep: 2,
    prompt: "How do new workflows usually get adopted by the people who do the work?",
    options: ["New tools are dropped on teams", "Training happens after people push back", "Some written how-to guides", "Planned roll-outs with training", "A team manages change and tracks adoption"],
    gapHint: "Plan training, a feedback loop and role changes for the people the agent will assist." },
  { id: "adapt_exec_sponsorship", dimension: "adapt", shortLabel: "Executive sponsor", effortPerStep: 1,
    prompt: "Is there an executive who will sponsor and unblock this pilot?",
    options: ["No sponsor", "Knows about it, not deciding", "Named, but little time for it", "Active, with regular check-ins", "A senior leader is accountable for it"],
    gapHint: "Get a named sponsor who can unblock budget, data access and cross-team decisions." },
  { id: "adapt_pilot_budget", dimension: "adapt", shortLabel: "Pilot budget", effortPerStep: 2,
    prompt: "Is money set aside for a short trial (people, software, AI usage)?",
    options: ["None", "On a wish list", "A small amount managers can approve", "Approved budget for a defined trial", "A funded program"],
    gapHint: "Ring-fence a small, time-boxed budget with a go/no-go gate at the end." },
  { id: "adopt_security_compliance", dimension: "adopt", shortLabel: "Security review", effortPerStep: 3,
    prompt: "Is there a clear way to get security and compliance approval for using AI?",
    options: ["Blocked", "Unclear, it would stall", "A slow case-by-case exception process", "A checklist with a set review time", "Pre-approved patterns"],
    gapHint: "Agree an LLM security checklist and review path before production traffic." },
  { id: "adopt_observability", dimension: "adopt", shortLabel: "Observability", effortPerStep: 3,
    prompt: "Could you see what the AI assistant did, how well it worked and what it cost, and get alerted when something goes wrong?",
    options: ["No, it would be a black box", "Basic activity logs", "Numbers for one system", "Dashboards that show what happened", "Cost, speed and quality are all tracked"],
    gapHint: "Add tracing and cost and latency dashboards so failures are visible." },
  { id: "adopt_human_in_loop", dimension: "adopt", shortLabel: "Human review", effortPerStep: 2,
    prompt: "Is it clear which decisions a person must check before the AI acts, and who that person is?",
    options: ["No checking, fully automatic", "Whoever happens to be around", "A review list, but no time limit", "Clear review steps", "Review deadlines, records and a way to override"],
    gapHint: "Define who approves high-impact actions, how fast, and how to override." },
  { id: "adopt_eval_testing", dimension: "adopt", shortLabel: "Evals", effortPerStep: 2,
    prompt: "Do you test the quality of AI answers before and after changes?",
    options: ["Use it and hope", "Occasional spot checks", "A few manual test cases", "A set of known good examples for key tasks", "Automatic quality checks before every release"],
    gapHint: "Write a golden set of real cases and re-run it on every change." },
  { id: "adopt_production_ownership", dimension: "adopt", shortLabel: "Production owner", effortPerStep: 1,
    prompt: "Who will look after the AI assistant once it is in daily use, including fixing problems?",
    options: ["Nobody", "A vendor, for now", "One team, informally", "Named business and technology owners", "Named owners, on-call cover and written fix guides"],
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
