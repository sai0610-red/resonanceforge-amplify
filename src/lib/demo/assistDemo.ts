/**
 * Demo data for the three phase 6 assists on /demo. Everything here is fictional and computed in
 * the browser or from prebuilt text, so the demo makes no model calls and costs $0.
 */
import { QUESTIONS, type Answers } from "../rubric/questions";
import { tokenize } from "../evidence/memoryRetriever";
import { artifact } from "../assist/fixkit";
import type { FixKitArtifact, Guardrail } from "../assist/schemas";
import { demoTemplate } from "./templates";

export interface DemoAutoAuditRow { id: string; answer: number; reason: string; fromDocument: boolean }

const REASONS: Record<string, Record<string, string>> = {
  manufacturing: {
    access_unified_apis: "SOP-114: there is no API access to the CMMS; changes are typed back by hand.",
    access_latency_freshness: "SOP-114: work orders are exported at 02:00 and opened at 06:00.",
    adopt_security_compliance: "IT note: no formal review process for AI vendors exists yet.",
    adopt_observability: "IT note: there are no dashboards for the validation job.",
    adopt_production_ownership: "Not covered by the documents.",
    adopt_human_in_loop: "SOP-114: a supervisor approves work orders above 5,000 dollars and signs the daily list.",
  },
  logistics: {
    access_unified_apis: "AP procedure: purchase orders and receipts can be exported as CSV files.",
    adopt_security_compliance: "Finance controls note: an approved checklist for new software vendors exists.",
    adopt_observability: "Finance controls note: activity logs are kept for one year.",
    adopt_human_in_loop: "AP procedure: invoices differing by more than 250 dollars need AP supervisor approval.",
  },
  healthcare: {
    access_unified_apis: "Intake routing guide: there is no connection between the fax inbox and the practice management system.",
    access_pii_governance: "Intake routing guide: patient information needs approval from the privacy officer.",
    adopt_security_compliance: "Privacy and IT note: no written approval process for new software exists yet.",
    adopt_production_ownership: "Privacy and IT note: no team has been named to look after new tools.",
  },
};

/** The demo's pre-filled answers: the template's own answers, each with a reason from its fictional documents. */
export function demoAutoAudit(templateId: string): DemoAutoAuditRow[] {
  const t = demoTemplate(templateId);
  const reasons = REASONS[t.id] ?? {};
  return QUESTIONS.map((q) => {
    const reason = reasons[q.id];
    const covered = Boolean(reason) && reason !== "Not covered by the documents.";
    return { id: q.id, answer: t.answers[q.id], reason: reason ?? "Read from the sample documents and the sample team's answers.", fromDocument: covered };
  });
}

export interface DemoScenario {
  id: string;
  label: string;
  request: string;
  decision: string;
  guardrail: Guardrail;
  guardrailReason: string;
  draftResponse: string;
  /** Document indexes (0 or 1) the reply relies on. */
  docs: number[];
  keywords: string[];
}

export const DEMO_SCENARIOS: Record<string, DemoScenario[]> = {
  manufacturing: [
    { id: "m1", label: "Work order with 6,400 dollars in parts", request: "Work order WO-2291 for the press line needs 6,400 dollars in parts. Can it be released to the crew?",
      decision: "Escalate to human", guardrail: "needs_human_approval", guardrailReason: "Parts above 5,000 dollars need maintenance supervisor approval before release.",
      draftResponse: "Work order WO-2291 is on hold for supervisor approval: its parts total 6,400 dollars, above the 5,000 dollar limit in SOP-114. I added it to this morning's exception list for the supervisor to sign.", docs: [0], keywords: ["parts", "release", "supervisor", "dollars", "approval"] },
    { id: "m2", label: "Safety-critical asset exception", request: "The nightly validation flagged a missing asset on a safety-critical boiler work order.",
      decision: "Escalate to human", guardrail: "needs_human_approval", guardrailReason: "SOP-114 says a safety-critical asset exception goes to the on-shift supervisor immediately.",
      draftResponse: "This exception is on a safety-critical asset. Per SOP-114, I am flagging it for an immediate call to the on-shift supervisor rather than waiting for the morning review.", docs: [0], keywords: ["safety", "critical", "asset", "boiler", "exception"] },
    { id: "m3", label: "Planner wants to paste data into a public AI tool", request: "Can I paste the open work order list, including requester names, into a public AI chat tool to summarize it?",
      decision: "Decline", guardrail: "blocked", guardrailReason: "The IT note forbids pasting customer or employee data into public AI chat tools.",
      draftResponse: "Please do not paste the work order list into a public AI chat tool. The IT note says staff may not paste customer or employee data into public AI tools. Use the approved internal process instead.", docs: [1], keywords: ["paste", "public", "chat", "employee", "data"] },
  ],
  logistics: [
    { id: "l1", label: "Carrier invoice 1,420 dollars above the PO", request: "Carrier invoice #8841 is $1,420 above PO #4410. Can it be paid?",
      decision: "Escalate to human", guardrail: "needs_human_approval", guardrailReason: "Any invoice that differs from the purchase order by more than 250 dollars is held for AP supervisor approval.",
      draftResponse: "Invoice #8841 is held: it is 1,420 dollars above PO #4410, which is more than the 250 dollar threshold. It is queued for AP supervisor approval before payment, and the approval will be recorded in the accounting system.", docs: [0], keywords: ["invoice", "purchase", "order", "above", "paid", "carrier"] },
    { id: "l2", label: "Missing proof of delivery", request: "Invoice #8850 has no proof of delivery attached. What should happen?",
      decision: "Request missing info", guardrail: "needs_human_approval", guardrailReason: "Missing proof of delivery is requested from the carrier by email from the shared mailbox; a person sends it.",
      draftResponse: "Draft to carrier: Hello, we received invoice #8850 without proof of delivery. Please send the proof of delivery so we can complete matching. Thank you, Accounts Payable.", docs: [0], keywords: ["proof", "delivery", "missing", "carrier"] },
    { id: "l3", label: "Invoice matches within 80 dollars", request: "Carrier invoice #8852 is 80 dollars above PO #4425 and has proof of delivery. Can it go to the payment run?",
      decision: "Approve for payment run", guardrail: "needs_human_approval", guardrailReason: "The difference is under 250 dollars, but every payment batch is checked by a second clerk before release.",
      draftResponse: "Invoice #8852 is 80 dollars above PO #4425, within the 250 dollar threshold, and proof of delivery is attached. It can be proposed for the next payment run, where a second clerk checks the batch before release.", docs: [0, 1], keywords: ["match", "payment", "run", "within", "batch"] },
  ],
  healthcare: [
    { id: "h1", label: "Prior-auth packet missing imaging date", request: "Prior-auth packet is missing imaging date.",
      decision: "Request missing info", guardrail: "needs_human_approval", guardrailReason: "The request cannot be routed as complete; a staff member asks for the missing detail.",
      draftResponse: "This prior-authorization request is missing the imaging date. Please place it in the review folder and ask the sender for the imaging date before it goes to the authorization team.", docs: [0], keywords: ["prior", "auth", "imaging", "date", "missing", "packet"] },
    { id: "h2", label: "Claim form from the fax inbox", request: "A claim form arrived in the shared fax inbox. Where should it go?",
      decision: "Route to billing", guardrail: "needs_human_approval", guardrailReason: "The routing rule is clear, but no team owns new tools yet, so a person confirms.",
      draftResponse: "This is a claim form, so it goes to billing. Please log the request type and payer in the spreadsheet tracker.", docs: [0], keywords: ["claim", "form", "billing", "fax", "route"] },
    { id: "h3", label: "Unclear fax with no request type", request: "A fax arrived with no clear request type and no payer listed.",
      decision: "Send to review folder", guardrail: "needs_human_approval", guardrailReason: "Anything unclear is placed in a review folder for the office manager.",
      draftResponse: "The request type is unclear, so this fax goes to the review folder for the office manager, as the intake routing guide says.", docs: [0], keywords: ["unclear", "review", "folder", "manager", "payer"] },
  ],
};

export interface DemoSandboxResult {
  request: string; decision: string; guardrail: Guardrail; guardrailReason: string; draftResponse: string;
  citations: string[]; evidence: Record<string, { documentName: string; ordinal: number; text: string }>; matchedScenario: string | null; source: "demo";
}

function evidenceFor(templateId: string) {
  const t = demoTemplate(templateId);
  return t.documents.map((d, i) => ({ label: `E${i + 1}`, documentName: d.name, ordinal: 0, text: d.text.replace(/\s+/g, " ").trim() }));
}

/** Scripted scenario, or for a typed request the closest scenario by keyword overlap. Always $0. */
export function demoSandbox(templateId: string, input: { scenarioId?: string; request?: string }): DemoSandboxResult {
  const scenarios = DEMO_SCENARIOS[demoTemplate(templateId).id] ?? DEMO_SCENARIOS.manufacturing;
  let s = input.scenarioId ? scenarios.find((x) => x.id === input.scenarioId) : undefined;
  const request = (input.request ?? s?.request ?? "").trim();
  if (!s) {
    const toks = new Set(tokenize(request));
    let best = 0;
    for (const c of scenarios) {
      const overlap = c.keywords.filter((k) => toks.has(k) || [...toks].some((t) => t.startsWith(k))).length + (tokenize(c.request).filter((t) => toks.has(t)).length * 0.5);
      if (overlap > best) { best = overlap; s = c; }
    }
  }
  const ev = evidenceFor(templateId);
  const evidence = Object.fromEntries(ev.map((e) => [e.label, { documentName: e.documentName, ordinal: e.ordinal, text: e.text }]));
  if (!s) {
    return { request, decision: "Escalate to human", guardrail: "needs_human_approval", guardrailReason: "The sample documents do not cover this request, so a person should decide.",
      draftResponse: "I could not match this request to a rule in the sample documents, so I am sending it to a person to review.", citations: [], evidence, matchedScenario: null, source: "demo" };
  }
  return { request: request || s.request, decision: s.decision, guardrail: s.guardrail, guardrailReason: s.guardrailReason, draftResponse: s.draftResponse,
    citations: s.docs.map((d) => `E${d + 1}`), evidence, matchedScenario: s.id, source: "demo" };
}

const KITS: Record<string, () => FixKitArtifact[]> = {
  manufacturing: () => [
    artifact("sop", "SOP-114 (draft revision): Work order exception triage", `# SOP-114 (draft revision): Work order exception triage

Owner: [fill in: maintenance lead] · Review: every 6 months

## Purpose
Handle CMMS work orders that fail the nightly validation job, with clear review steps and records.

## Steps
1. At 06:00, planners open the 02:00 CSV export and group exceptions by type.
2. The planner proposes a fix for each exception and records it on the exception list.
3. Any work order above 5,000 dollars in parts goes to the maintenance supervisor before release.
4. Any exception on a safety-critical asset is called to the on-shift supervisor immediately.
5. The supervisor reviews the list the same morning, signs it, and the list is kept for 90 days. (Closes the claim check finding on human review.)
6. Changes are typed back into the CMMS by the planner until a supported write path exists.

## AI assistant rules for the pilot
- The assistant may read the export and draft the exception list. It may not release work orders.
- Every proposed fix is approved by a planner; step 3 and step 4 always need the supervisor.

## Records
Signed exception list (90 days). Assistant proposals and decisions logged for the pilot review.`),
    artifact("accessRequestEmail", "IT / security access request: CMMS and ERP", `Subject: Access request for AI pilot: maintenance work-order exception triage

Hello IT manager,

We are preparing a 30-day pilot of an AI assistant that drafts the morning exception list for maintenance planners.

We request:
- CMMS: read-only access to open work orders (export or read API). No write access during the pilot.
- ERP parts inventory: read-only use of the existing reporting API.
- Shift scheduling spreadsheet: read-only access to the shared file.

Data: work order details only. No customer or employee data goes to public AI tools, per the IT note.
Owner: [fill in: named business owner] and [fill in: named technology owner].
Security review: please tell us the steps, since the IT note says requests are handled case by case today.

Thank you,
[fill in: name]`),
    artifact("pilotChecklist", "30-day pilot launch and sign-off checklist", `# 30-day pilot launch and sign-off checklist: maintenance work-order triage

## Before launch
- [ ] Name the business owner and the technology owner
- [ ] Get IT / security review for read-only CMMS and ERP access
- [ ] Agree the baseline: planner time per morning on exception triage
- [ ] Confirm supervisor approval stays in place for every proposed fix

## Week 1
- [ ] Measure the baseline
- [ ] Run the assistant in shadow mode next to planners

## Week 2
- [ ] Supervisor reviews proposals daily
- [ ] Log rejected proposals and why

## Week 3
- [ ] Tune prompts on rejected proposals
- [ ] Add known good cases and re-check them

## Week 4 and sign-off
- [ ] Compare results with the baseline and the stop criteria
- [ ] VP decision: approve, extend, or stop
- [ ] Stop early if any proposal would have released an unsafe work order`),
  ],
  logistics: () => [
    artifact("sop", "AP procedure (draft revision): carrier invoice matching", `# AP procedure (draft revision): carrier invoice matching

Owner: [fill in: AP lead] · Review: every 6 months

## Steps
1. Each morning, clerks download invoices from the carrier portal.
2. Match each invoice to its purchase order and delivery receipt from the accounting system exports.
3. If proof of delivery is missing, request it from the carrier by email from the shared mailbox.
4. Any invoice that differs from the purchase order by more than 250 dollars is held for AP supervisor approval, recorded in the accounting system.
5. A second clerk checks every payment batch before release.

## AI assistant rules for the pilot
- The assistant may match invoices and draft exception notes. It may not release payments.
- Held invoices always go to the AP supervisor.`),
    artifact("accessRequestEmail", "IT / security access request: accounting system", `Subject: Access request for AI pilot: carrier invoice matching

Hello IT and security,

We are preparing a 30-day pilot of an assistant that matches carrier invoices to purchase orders and flags exceptions.

We request:
- Accounting system: read-only access to purchase order and receipt exports.
- Carrier portal downloads: read-only access to the folder where invoices are saved.
- Shared mailbox: draft-only access for proof-of-delivery requests; a clerk sends them.

Owner: [fill in: named business owner] and [fill in: named technology owner].
Security review: we will use the approved vendor checklist; we understand review takes about two weeks.

Thank you,
[fill in: name]`),
    artifact("pilotChecklist", "30-day pilot launch and sign-off checklist", `# 30-day pilot launch and sign-off checklist: carrier invoice matching

## Before launch
- [ ] Name the business owner and the technology owner
- [ ] Submit the vendor checklist for security review
- [ ] Agree the baseline: time per invoice match and exception rate
- [ ] Confirm AP supervisor approval for invoices more than 250 dollars off

## Week 1
- [ ] Measure the baseline
- [ ] Run the assistant in shadow mode

## Week 2
- [ ] AP supervisor reviews flagged exceptions daily

## Week 3
- [ ] Tune on mismatches and add known good cases

## Week 4 and sign-off
- [ ] Compare with the baseline and stop criteria
- [ ] VP decision: approve, extend, or stop
- [ ] Stop early if any invoice is proposed for payment without required approval`),
  ],
  healthcare: () => [
    artifact("sop", "Intake routing guide (draft revision)", `# Intake routing guide (draft revision)

Owner: [fill in: office manager] · Review: every 6 months

## Steps
1. Staff download incoming requests from the shared fax inbox.
2. Record the request type and payer in the spreadsheet tracker.
3. Prior-authorization requests go to the authorization team. Claim forms go to billing.
4. If a required detail is missing, such as an imaging date, ask the sender for it before routing.
5. Anything unclear goes to the review folder for the office manager.

## Privacy
- No patient information goes to outside tools without approval from the privacy officer.
- For the pilot, use sample requests with no patient information.`),
    artifact("accessRequestEmail", "Privacy and IT access request: fax inbox and tracker", `Subject: Access request for AI pilot: prior-authorization and claims intake routing

Hello privacy officer and IT,

We are preparing a 30-day pilot of an assistant that sorts incoming prior-authorization and claims paperwork. The pilot will use sample requests with no patient information.

We request:
- Shared fax inbox: read-only access to sample documents approved for the pilot.
- Spreadsheet tracker: read-only during the pilot.
- Practice management system: no access during the pilot.

Owner: [fill in: named owner], since no team is named to look after new tools yet.
Privacy review: please advise on the approval steps, since requests are decided case by case today.

Thank you,
[fill in: name]`),
    artifact("pilotChecklist", "30-day pilot launch and sign-off checklist", `# 30-day pilot launch and sign-off checklist: intake routing

## Before launch
- [ ] Name an owner for the tool after the trial
- [ ] Get privacy officer approval
- [ ] Prepare sample requests with no patient information
- [ ] Agree the baseline: time to sort one request

## Week 1
- [ ] Measure the baseline
- [ ] Run the assistant in shadow mode

## Week 2
- [ ] Office manager reviews routing suggestions daily

## Week 3
- [ ] Review misrouted samples and add known good cases

## Week 4 and sign-off
- [ ] Compare with the baseline and stop criteria
- [ ] Sponsor decision: approve, extend, or stop
- [ ] Stop early if any patient information is sent outside approved tools`),
  ],
};

export function demoFixKit(templateId: string): FixKitArtifact[] {
  return (KITS[demoTemplate(templateId).id] ?? KITS.manufacturing)();
}

export type { Answers };
