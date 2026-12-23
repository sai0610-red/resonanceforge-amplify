/**
 * Fictional demo templates for three industries. Every company, document and figure here is
 * invented to show the product without a real customer. No real company, person, patient or
 * figure appears here, and the healthcare template uses no patient information.
 */
import type { Answers } from "../rubric/questions";
import type { WorkflowContext } from "../agents/prompts";
import { DEMO_ANSWERS, DEMO_CONTEXT, DEMO_DOCUMENTS, DEMO_REPLIES } from "./redRiver";

export interface DemoTemplate {
  id: string;
  industry: string;
  company: string;
  blurb: string;
  context: WorkflowContext;
  answers: Answers;
  documents: { name: string; text: string }[];
  /** Scripted replies. "{D1}" / "{D2}" point at the template's first / second document. */
  replies: Record<string, unknown>;
  docPrefixes: [string, string];
}

const logistics: DemoTemplate = {
  id: "logistics",
  industry: "Supply chain & finance",
  company: "Harbor Lane Logistics (fictional)",
  blurb: "Match carrier invoices to purchase orders and delivery records, and flag exceptions.",
  context: {
    orgName: "Harbor Lane Logistics (fictional demo)",
    workflowName: "Purchase-order exceptions and carrier invoice matching",
    workflowDescription: "Accounts payable clerks compare carrier invoices with purchase orders and delivery receipts, and chase mismatches in price, fuel surcharge or missing proof of delivery before payment.",
    systems: ["Accounting system", "Carrier invoice portal", "Shared mailbox"],
  },
  answers: {
    access_data_quality: 3, access_unified_apis: 3, access_pii_governance: 3, access_latency_freshness: 3, access_integrations: 3,
    adapt_ai_strategy: 3, adapt_talent_partners: 3, adapt_change_management: 3, adapt_exec_sponsorship: 4, adapt_pilot_budget: 3,
    adopt_security_compliance: 3, adopt_observability: 3, adopt_human_in_loop: 3, adopt_production_ownership: 3, adopt_eval_testing: 3,
  },
  documents: [
    {
      name: "AP procedure - carrier invoice matching (fictional).md",
      text: `Purpose. This procedure covers matching carrier invoices to purchase orders and delivery receipts.

Matching. Clerks download invoices from the carrier portal each morning. The accounting system can export purchase orders and receipts as CSV files, and the finance team uses a read-only reporting connection for month-end.

Approval. Any invoice that differs from the purchase order by more than 250 dollars is held and approved by the AP supervisor before payment. The supervisor records each approval in the accounting system.

Exceptions. Missing proof of delivery is requested from the carrier by email from the shared mailbox.`,
    },
    {
      name: "Finance controls note (fictional).md",
      text: `Controls. Payment runs happen twice a week. Every payment batch is checked by a second clerk before release.

AI tools. The finance team has an approved checklist for new software vendors, and security review usually takes about two weeks. Activity logs in the accounting system are kept for one year.`,
    },
  ],
  docPrefixes: ["AP procedure", "Finance controls"],
  replies: {
    diagnostician: {
      dimensions: {
        access: { narrative: "Invoices, purchase orders and receipts can be exported as files, and finance already uses a read-only reporting connection [{D1}], so an assistant could read the matching data without new integrations.", citations: ["{D1}"] },
        adapt: { narrative: "An active executive sponsor and a small approved budget make a short trial realistic, provided the AP team is involved early.", citations: [] },
        adopt: { narrative: "A vendor checklist and supervisor approval for mismatches above 250 dollars [{D1}] give a base for safe use, and a second clerk already checks every payment batch [{D2}].", citations: ["{D1}", "{D2}"] },
      },
      claimChecks: [
        { questionId: "adopt_human_in_loop", claimedAnswer: 3, evidenceSuggests: 4, explanation: "The procedure requires supervisor approval above 250 dollars, and every payment batch is checked by a second clerk, which is a defined review step.", citations: ["{D1}", "{D2}"] },
      ],
    },
    architect: {
      summary: "An assistant matches each carrier invoice to its purchase order and receipt, explains mismatches, and puts a review list in front of the AP supervisor; it never releases a payment.",
      agents: [
        { name: "Collector", responsibility: "Gather the day's invoices, purchase orders and delivery receipts.", tools: ["Carrier invoice portal", "Accounting CSV export"], humanApproval: false },
        { name: "Matcher", responsibility: "Compare price, fuel surcharge and proof of delivery, and explain each mismatch.", tools: ["Accounting reporting connection (read-only)"], humanApproval: false },
        { name: "Review list", responsibility: "Prepare the supervisor's approval list for held invoices.", tools: ["Accounting system"], humanApproval: true },
      ],
      dataFlows: ["Invoices and exports -> Collector -> Matcher -> review list -> AP supervisor approves -> payment run"],
      guardrails: ["No payment is released by the assistant", "Mismatches above 250 dollars always go to the supervisor", "Every flag cites the invoice and purchase order"],
      citations: ["{D1}"],
    },
    pilot_planner: {
      objective: "Reduce the time clerks spend matching carrier invoices while keeping supervisor approval for held invoices.",
      scopeIn: ["Carrier invoices for one business unit", "Price, surcharge and proof-of-delivery mismatches"],
      scopeOut: ["Releasing payments", "Changing supplier contracts"],
      successMetrics: [
        { metric: "Matching time per invoice", howMeasured: "Clerk time log, baseline measured in week 1", target: "Goal to validate: lower than the baseline" },
        { metric: "Correctly flagged mismatches", howMeasured: "Supervisor review of flagged and unflagged invoices", target: "Goal to validate: agreed with the AP supervisor in week 1" },
      ],
      weeks: [{ week: 1, focus: "Measure baseline matching time; run in shadow mode" }, { week: 2, focus: "Supervisor reviews the flagged list daily" }, { week: 3, focus: "Add missed cases to the test set" }, { week: 4, focus: "Go/no-go review with the sponsor" }],
      raci: [{ role: "Finance director", responsibility: "Sponsor and go/no-go decision" }, { role: "AP supervisor", responsibility: "Daily review and approval" }],
      killCriteria: ["Any payment released without the required approval", "Supervisor rejects most flags after week 3"],
      citations: ["{D1}"],
    },
    critic: {
      risks: [
        { risk: "Carrier invoice layouts differ, so matching may miss or misread fields.", severity: "medium", mitigation: "Start with the largest carriers and add layouts to the test set.", citations: ["{D1}"] },
        { risk: "Missing proof of delivery is handled by email, which is hard to track.", severity: "medium", mitigation: "Log each request from the shared mailbox in the review list.", citations: ["{D1}"] },
      ],
      recommendedVerdict: "Ready for pilot",
      verdictRationale: "Agrees with the rubric: a read-only shadow-mode trial is reasonable.",
    },
  },
};

const healthcare: DemoTemplate = {
  id: "healthcare",
  industry: "Healthcare administration",
  company: "Lakeside Community Clinic Network (fictional)",
  blurb: "Route incoming prior-authorization and claims paperwork to the right admin team. No patient information is used.",
  context: {
    orgName: "Lakeside Community Clinic Network (fictional demo)",
    workflowName: "Prior-authorization and claims intake routing",
    workflowDescription: "Front-office administrators sort incoming prior-authorization requests and claim forms by type and payer, and send each to the right team. The demo uses no patient information.",
    systems: ["Shared fax inbox", "Practice management system", "Spreadsheet tracker"],
  },
  answers: {
    access_data_quality: 3, access_unified_apis: 2, access_pii_governance: 2, access_latency_freshness: 3, access_integrations: 2,
    adapt_ai_strategy: 2, adapt_talent_partners: 2, adapt_change_management: 3, adapt_exec_sponsorship: 3, adapt_pilot_budget: 2,
    adopt_security_compliance: 2, adopt_observability: 2, adopt_human_in_loop: 3, adopt_production_ownership: 2, adopt_eval_testing: 2,
  },
  documents: [
    {
      name: "Intake routing guide (fictional).md",
      text: `Purpose. This guide explains how incoming prior-authorization requests and claim forms are sorted.

Intake. Most requests arrive in the shared fax inbox as PDF files. Staff download them and type the request type and payer into a spreadsheet tracker. There is no connection between the fax inbox and the practice management system.

Routing. Prior-authorization requests go to the authorization team. Claim forms go to billing. Anything unclear is placed in a review folder for the office manager.

Privacy. Staff must not send patient information to outside tools without approval from the privacy officer.`,
    },
    {
      name: "Privacy and IT note (fictional).md",
      text: `Privacy. A written process for approving new software that handles patient information does not exist yet; requests are decided case by case.

Ownership. No team has been named to look after new software tools after a trial ends.

Records. The spreadsheet tracker is saved on a shared drive and backed up weekly.`,
    },
  ],
  docPrefixes: ["Intake routing", "Privacy and IT"],
  replies: {
    diagnostician: {
      dimensions: {
        access: { narrative: "Requests arrive as faxed PDF files and are typed into a spreadsheet, with no connection to the practice management system [{D1}], so an assistant could help sort but not move work automatically.", citations: ["{D1}"] },
        adapt: { narrative: "The plan, people and budget for a trial are still early, so a small trial needs a named sponsor and a small agreed budget first.", citations: [] },
        adopt: { narrative: "There is no written approval process for software that handles patient information, and no team owns new tools after a trial [{D2}]. The routing guide does require unclear items to go to the office manager [{D1}].", citations: ["{D2}", "{D1}"] },
      },
      claimChecks: [
        { questionId: "adopt_production_ownership", claimedAnswer: 2, evidenceSuggests: 1, explanation: "The IT note says no team has been named to look after new software tools after a trial ends.", citations: ["{D2}"] },
      ],
    },
    architect: {
      summary: "An assistant reads incoming request types and payers, suggests the right team, and sends unclear items to the office manager. It works on request type and payer only, and staff confirm every routing.",
      agents: [
        { name: "Sorter", responsibility: "Identify request type and payer from each incoming file.", tools: ["Shared fax inbox"], humanApproval: false },
        { name: "Router", responsibility: "Suggest the authorization team, billing, or the office manager's review folder.", tools: ["Spreadsheet tracker"], humanApproval: true },
      ],
      dataFlows: ["Fax inbox -> Sorter -> Router suggestion -> staff confirm -> tracker updated"],
      guardrails: ["Staff confirm every routing", "Unclear items go to the office manager", "No patient information is sent to outside tools without privacy officer approval"],
      citations: ["{D1}"],
    },
    pilot_planner: {
      objective: "Test whether suggested routing reduces sorting time while staff keep control of every decision.",
      scopeIn: ["Request type and payer routing", "One clinic"],
      scopeOut: ["Clinical decisions", "Sending patient information to outside tools"],
      successMetrics: [
        { metric: "Sorting time per request", howMeasured: "Staff time log, baseline measured in week 1", target: "Goal to validate: lower than the baseline" },
        { metric: "Suggestions accepted by staff", howMeasured: "Staff confirm or correct each suggestion", target: "Goal to validate: agreed with the office manager in week 1" },
      ],
      weeks: [{ week: 1, focus: "Privacy review; measure baseline sorting time" }, { week: 2, focus: "Shadow mode: suggestions shown, staff decide" }, { week: 3, focus: "Review corrections with staff" }, { week: 4, focus: "Go/no-go review with the sponsor" }],
      raci: [{ role: "Office manager", responsibility: "Daily review of unclear items" }, { role: "Privacy officer", responsibility: "Approval before any patient information is used" }],
      killCriteria: ["Any patient information sent outside approved systems", "Staff correct most suggestions after week 3"],
      citations: ["{D1}"],
    },
    critic: {
      risks: [
        { risk: "Patient information could reach an outside tool without approval.", severity: "high", mitigation: "Get privacy officer approval and limit the trial to request type and payer.", citations: ["{D1}", "{D2}"] },
        { risk: "No team is named to look after the tool after the trial.", severity: "high", mitigation: "Name an owner before the trial starts.", citations: ["{D2}"] },
      ],
      recommendedVerdict: "Needs work",
      verdictRationale: "Agrees with the rubric.",
    },
  },
};

export const DEMO_TEMPLATES: DemoTemplate[] = [
  {
    id: "manufacturing",
    industry: "Manufacturing",
    company: "Red River Components (fictional)",
    blurb: "Sort maintenance work orders that fail checks and route them to the right crew.",
    context: DEMO_CONTEXT,
    answers: DEMO_ANSWERS,
    documents: DEMO_DOCUMENTS,
    replies: DEMO_REPLIES as unknown as Record<string, unknown>,
    docPrefixes: ["SOP-114", "IT note"],
  },
  logistics,
  healthcare,
];

export function demoTemplate(id: string | null | undefined): DemoTemplate {
  return DEMO_TEMPLATES.find((t) => t.id === id) ?? DEMO_TEMPLATES[0];
}
