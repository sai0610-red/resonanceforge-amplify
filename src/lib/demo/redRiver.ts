/**
 * Fictional demo data. "Red River Components" is an invented DFW parts manufacturer used to show
 * the product end to end without a real customer. No real company, person or figure appears here.
 */
import type { Answers } from "../rubric/questions";
import type { WorkflowContext } from "../agents/prompts";

export const DEMO_CONTEXT: WorkflowContext = {
  orgName: "Red River Components (fictional demo)",
  workflowName: "Maintenance work-order exception triage",
  workflowDescription: "Planners review CMMS work orders that fail validation (missing asset, wrong priority, parts not reserved), fix them, and route them to the right crew before the morning shift.",
  systems: ["CMMS", "ERP parts inventory", "Shift scheduling spreadsheet"],
};

export const DEMO_ANSWERS: Answers = {
  access_data_quality: 3, access_unified_apis: 2, access_pii_governance: 3, access_latency_freshness: 2, access_integrations: 3,
  adapt_ai_strategy: 3, adapt_talent_partners: 3, adapt_change_management: 3, adapt_exec_sponsorship: 3, adapt_pilot_budget: 3,
  adopt_security_compliance: 2, adopt_observability: 2, adopt_human_in_loop: 2, adopt_production_ownership: 2, adopt_eval_testing: 2,
};

export const DEMO_DOCUMENTS: { name: string; text: string }[] = [
  {
    name: "SOP-114 Work order exception handling (fictional).md",
    text: `Purpose. This procedure covers CMMS work orders that fail the nightly validation job.

Nightly export. The CMMS exports open work orders to a CSV file at 02:00. Planners open the file at 06:00. There is no API access to the CMMS; changes are typed back into the CMMS screens by hand.

Approval. A maintenance supervisor approves every work order above 5,000 dollars in parts before release. The supervisor signs the printed exception list each morning and the list is kept for 90 days.

Parts. Parts reservations are checked against the ERP inventory screen. The ERP has a read-only reporting API that the finance team uses for month-end.

Escalation. If a safety-critical asset has an exception, the planner calls the on-shift supervisor immediately.`,
  },
  {
    name: "IT note - AI tool usage (fictional).md",
    text: `AI tools. Staff may not paste customer or employee data into public AI chat tools. A formal review process for AI vendors has not been written yet; requests go to the IT manager case by case.

Logging. Application logs for the CMMS are kept for 14 days on the vendor side. We do not have dashboards for the validation job; failures are noticed when planners complain.`,
  },
];

/** Scripted agent replies for the offline demo (RF_LLM=fake). E9 is deliberately bogus to show citation scrubbing. */
export const DEMO_REPLIES = {
  diagnostician: {
    dimensions: {
      access: { narrative: "Work orders arrive as a nightly CSV and edits are typed back by hand [{SOP}], so an agent could read but not act. The ERP reporting API is a usable read path for parts [{SOP}].", citations: ["{SOP}", "E9"] },
      adapt: { narrative: "Sponsorship, budget and talent are all at a middle level: enough to start a small pilot, not enough to scale it without a named owner.", citations: [] },
      adopt: { narrative: "There is no written AI review process [{IT}] and no dashboards for the validation job [{IT}], so failures would be noticed late.", citations: ["{IT}"] },
    },
    claimChecks: [
      { questionId: "adopt_human_in_loop", claimedAnswer: 2, evidenceSuggests: 3, explanation: "SOP-114 already requires supervisor approval above 5,000 dollars and a signed daily exception list, which is a defined review gate.", citations: ["{SOP}"] },
    ],
  },
  architect: {
    summary: "Three agents read the nightly export, propose fixes and queue them for a supervisor; nothing writes to the CMMS without approval.",
    agents: [
      { name: "Intake", responsibility: "Parse the 02:00 CSV export and group exceptions by type.", tools: ["CMMS CSV export"], humanApproval: false },
      { name: "Fixer", responsibility: "Propose a corrected priority, asset and parts reservation for each exception.", tools: ["ERP reporting API (read-only)"], humanApproval: false },
      { name: "Router", responsibility: "Build the morning review list; flag safety-critical assets for an immediate call.", tools: ["Shift schedule"], humanApproval: true },
    ],
    dataFlows: ["CSV export -> Intake -> Fixer -> review list -> supervisor -> planner types approved fixes into CMMS"],
    guardrails: ["No CMMS writes in the pilot", "Safety-critical assets always escalate to a person", "Every proposal cites the source row"],
    citations: ["{SOP}"],
  },
  pilot_planner: {
    objective: "Cut the time planners spend on morning exception triage while keeping supervisor approval in place.",
    scopeIn: ["Validation exceptions from the nightly export", "One plant, one shift"],
    scopeOut: ["Writing to the CMMS", "Safety-critical assets"],
    successMetrics: [
      { metric: "Triage time per morning", howMeasured: "Planner time log, baseline measured in week 1", target: "Goal to validate: 50% lower" },
      { metric: "Accepted proposals", howMeasured: "Supervisor accept/reject on the review list", target: "Goal to validate: 80% accepted" },
    ],
    weeks: [ { week: 1, focus: "Baseline triage time; run agents in shadow mode" }, { week: 2, focus: "Supervisor reviews proposals daily" }, { week: 3, focus: "Tune prompts on rejected proposals; add golden cases" }, { week: 4, focus: "Go/no-go review with sponsor" } ],
    raci: [ { role: "Maintenance manager", responsibility: "Sponsor and go/no-go decision" }, { role: "Lead planner", responsibility: "Daily use and feedback" }, { role: "IT manager", responsibility: "Security review and access" } ],
    killCriteria: ["Any proposal that would have released an unsafe work order", "Acceptance below 50% after week 3"],
    citations: ["{SOP}"],
  },
  critic: {
    risks: [
      { risk: "No CMMS API, so approved fixes are still typed by hand and errors can creep in.", severity: "high", mitigation: "Keep the pilot read-only and measure re-keying errors.", citations: ["{SOP}"] },
      { risk: "No AI vendor review process yet.", severity: "high", mitigation: "Agree a one-page AI security checklist with the IT manager before week 2.", citations: ["{IT}"] },
      { risk: "Validation job failures are invisible.", severity: "medium", mitigation: "Alert when the 02:00 export is late or empty.", citations: ["{IT}"] },
    ],
    recommendedVerdict: "Needs work",
    verdictRationale: "Agrees with the rubric: start in shadow mode only after the security checklist exists.",
  },
} as const;
