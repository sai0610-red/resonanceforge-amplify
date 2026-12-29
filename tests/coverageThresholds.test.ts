import { describe, expect, it } from "vitest";
import { findTopicEvidence, modelAnswerMap, recoverCoverage, splitSentences } from "../src/lib/assist/coverage";
import { applyThreshold, parseMoneyAmounts, parseRequestAmount, parseThresholdRules, triggers } from "../src/lib/assist/thresholds";
import { normalizeAutoAudit, AutoAuditModelSchema, NOT_COVERED_REASON } from "../src/lib/assist/schemas";
import { QUESTIONS } from "../src/lib/rubric";

const nc = (id: string) => ({ id, answer: 2, reason: NOT_COVERED_REASON, fromDocument: false });
const allUncovered = () => QUESTIONS.map((q) => nc(q.id));

describe("auto-audit coverage recovery", () => {
  const ops = [
    { name: "Orders procedure.md", text: "Clerks download orders from the supplier portal each morning. The billing system can export orders as CSV files.\n\nA team lead approves every refund above 300 dollars." },
    { name: "Systems note.md", text: "Activity logs in the billing system are kept for six months. The files are backed up weekly." },
  ];
  it("restores questions the documents answer in operational words", () => {
    const out = recoverCoverage(allUncovered(), ops);
    const by = Object.fromEntries(out.map((a) => [a.id, a]));
    for (const id of ["access_unified_apis", "access_integrations", "access_latency_freshness", "adopt_observability", "adopt_human_in_loop"]) {
      expect(by[id].fromDocument, id).toBe(true);
      expect(by[id].reason, id).toMatch(/\.md\)/);
    }
    expect(by.access_latency_freshness.reason).toMatch(/each morning/);
  });
  it("leaves topics the documents never mention as not covered", () => {
    const out = recoverCoverage(allUncovered(), ops);
    const by = Object.fromEntries(out.map((a) => [a.id, a]));
    for (const id of ["adapt_ai_strategy", "adapt_pilot_budget", "adapt_exec_sponsorship", "adopt_eval_testing"]) expect(by[id].fromDocument, id).toBe(false);
  });
  it("does not treat backups as evidence of data freshness", () => {
    const docs = [{ name: "n.md", text: "The spreadsheet tracker is saved on a shared drive and backed up weekly." }];
    expect(findTopicEvidence("access_latency_freshness", docs)).toBeNull();
  });
  it("does not treat vendor review as human review of the work", () => {
    const docs = [{ name: "n.md", text: "A formal review process for AI vendors has not been written yet." }];
    expect(findTopicEvidence("adopt_human_in_loop", docs)).toBeNull();
    expect(findTopicEvidence("adopt_security_compliance", docs)).not.toBeNull();
  });
  it("never changes an answer the model marked covered", () => {
    const answers = QUESTIONS.map((q) => ({ id: q.id, answer: 5, reason: "Model reason", fromDocument: true }));
    expect(recoverCoverage(answers, ops)).toEqual(answers);
  });
  it("keeps the model's own score when it gave one other than the placeholder 2", () => {
    const raw = AutoAuditModelSchema.parse({ answers: [{ id: "access_latency_freshness", answer: 4, covered: false, reason: "Not covered by the documents." }] });
    const out = recoverCoverage(normalizeAutoAudit(raw), ops, modelAnswerMap(raw));
    expect(out.find((a) => a.id === "access_latency_freshness")).toMatchObject({ answer: 4, fromDocument: true });
  });
  it("quotes a sentence that exists in the documents", () => {
    const out = recoverCoverage(allUncovered(), ops);
    const text = ops.map((d) => d.text).join(" ");
    for (const a of out.filter((x) => x.fromDocument)) {
      const q = a.reason.match(/^"(.*)" \(/)?.[1] ?? "";
      expect(text).toContain(q);
    }
  });
  it("does nothing without documents", () => {
    expect(recoverCoverage(allUncovered(), [])).toEqual(allUncovered());
  });
  it("splits sentences", () => {
    expect(splitSentences([{ name: "a", text: "One thing happens here today. Another thing happens here today." }]).map((s) => s.text)).toEqual(["One thing happens here today.", "Another thing happens here today."]);
  });
});

describe("money parsing", () => {
  it("reads currency formats", () => {
    expect(parseMoneyAmounts("$1,200.00")).toEqual([1200]);
    expect(parseMoneyAmounts("USD 75")).toEqual([75]);
    expect(parseMoneyAmounts("1,200 dollars and $3.50")).toEqual([1200, 3.5]);
    expect(parseMoneyAmounts("$2k")).toEqual([2000]);
  });
  it("ignores bare numbers such as ids and counts", () => {
    expect(parseMoneyAmounts("Invoice 7802 for 6 items, WO-2325")).toEqual([]);
  });
  it("finds the request amount and tells differences from values", () => {
    expect(parseRequestAmount("Invoice 7802 is 120 dollars higher than its purchase order")).toEqual({ amount: 120, kind: "difference" });
    expect(parseRequestAmount("Work order WO-2325 needs $1,200.00 in parts")).toEqual({ amount: 1200, kind: "value" });
    expect(parseRequestAmount("Invoice 7802 needs checking")).toBeNull();
    expect(parseRequestAmount("It is $100 over on a $900 invoice")).toBeNull();
  });
});

describe("threshold rules", () => {
  it("parses strict and inclusive limits", () => {
    expect(parseThresholdRules(["A supervisor approves every work order above 5,000 dollars in parts."])[0]).toMatchObject({ limit: 5000, inclusive: false });
    expect(parseThresholdRules(["Refunds of $1,000.00 or more need manager approval."])[0]).toMatchObject({ limit: 1000, inclusive: true });
    expect(parseThresholdRules(["Any invoice that differs from the purchase order by more than 250 dollars is held and approved by the AP supervisor."])[0]).toMatchObject({ limit: 250, inclusive: false });
  });
  it("ignores amounts in sentences that are not about approval", () => {
    expect(parseThresholdRules(["The fee is more than 20 dollars."])).toEqual([]);
  });
  it("compares equal-to-limit correctly", () => {
    const strict = parseThresholdRules(["A supervisor approves orders above $500."])[0];
    const incl = parseThresholdRules(["Orders of $500 or more need supervisor approval."])[0];
    expect(triggers(strict, 500)).toBe(false);
    expect(triggers(strict, 500.01)).toBe(true);
    expect(triggers(incl, 500)).toBe(true);
    expect(triggers(incl, 499.99)).toBe(false);
  });
});

describe("sandbox threshold decisions", () => {
  const ap = ["Any invoice that differs from the purchase order by more than 250 dollars is held and approved by the AP supervisor before payment."];
  const wo = ["A maintenance supervisor approves every work order above 5,000 dollars in parts before release."];
  it("approves a difference below the limit that the model escalated", () => {
    const out = applyThreshold("Escalate to human", "Carrier invoice 7802 is 120 dollars higher than its purchase order and has proof of delivery. Does the AP supervisor need to approve it?", ap, "The invoice exceeds the purchase order by more than 250 dollars.");
    expect(out).toMatchObject({ decision: "Approve", changed: true });
    expect(out.reason).toMatch(/120 is not above the 250/);
  });
  it("approves a value below the limit that the model declined", () => {
    const out = applyThreshold("Decline", "Work order WO-2325 needs 1,200 dollars in parts. Does a maintenance supervisor have to approve it before release?", wo, "The work order does not require supervisor approval.");
    expect(out.decision).toBe("Approve");
  });
  it("approves a value equal to a strict limit", () => {
    expect(applyThreshold("Escalate to human", "Work order WO-1 needs $5,000.00 in parts. Does a supervisor have to approve it?", wo).decision).toBe("Approve");
  });
  it("escalates a value equal to an inclusive limit that the model approved", () => {
    const rules = ["Work orders of $5,000 or more in parts need maintenance supervisor approval."];
    expect(applyThreshold("Approve", "Work order WO-1 needs 5,000 dollars in parts. Can it be released?", rules).decision).toBe("Escalate to human");
  });
  it("escalates an amount above the limit that the model approved", () => {
    expect(applyThreshold("Approve", "Work order WO-2291 needs 6,400 dollars in parts. Can it be released?", wo).decision).toBe("Escalate to human");
    expect(applyThreshold("Approve", "Carrier invoice 7781 is 400 dollars higher than its purchase order.", ap).decision).toBe("Escalate to human");
  });
  it("keeps a correct escalation above the limit", () => {
    expect(applyThreshold("Escalate to human", "Work order WO-2291 needs 6,400 dollars in parts.", wo).changed).toBe(false);
  });
  it("does nothing when the request has no amount", () => {
    expect(applyThreshold("Escalate to human", "Does a supervisor have to approve this work order?", wo).changed).toBe(false);
  });
  it("does nothing when the documents state no approval limit", () => {
    expect(applyThreshold("Escalate to human", "Work order WO-1 needs 100 dollars in parts. Does a supervisor approve it?", ["Planners review work orders."]).changed).toBe(false);
  });
  it("does not approve when something is missing", () => {
    expect(applyThreshold("Request missing info", "Invoice 9 is 50 dollars higher than its purchase order and proof of delivery is missing.", ap).changed).toBe(false);
    expect(applyThreshold("Escalate to human", "Invoice 9 is 50 dollars higher than its purchase order but has no proof of delivery. Does the supervisor approve it?", ap).changed).toBe(false);
  });
  it("does not apply a difference limit to a plain amount", () => {
    expect(applyThreshold("Escalate to human", "Invoice 9 is for 100 dollars. Does the supervisor approve it?", ap).changed).toBe(false);
  });
  it("does not override a decline that is not about approval", () => {
    expect(applyThreshold("Decline", "Work order WO-1 needs 100 dollars in parts. Can I release it without validation?", wo, "Safety checks are required.").changed).toBe(false);
  });
  it("leaves the decision alone when two different limits could apply", () => {
    const rules = ["Work orders above 5,000 dollars in parts need supervisor approval. Work orders above 2,000 dollars in parts need planner approval."];
    expect(applyThreshold("Escalate to human", "Work order WO-1 needs 3,000 dollars in parts. Does it need approval?", rules).changed).toBe(false);
  });
});

describe("draft correction after a code threshold change", () => {
  const ap = ["Any invoice that differs from the purchase order by more than 250 dollars is held and approved by the AP supervisor before payment."];
  const req = "Carrier invoice 7802 is 120 dollars higher than its purchase order and has proof of delivery. Does the AP supervisor need to approve it?";
  it("replaces a draft that still says approval is required below the limit", async () => {
    const { correctDraft } = await import("../src/lib/assist/thresholds");
    const out = applyThreshold("Escalate to human", req, ap, "exceeds 250");
    const d = correctDraft("This invoice exceeds the allowable difference of 250 dollars and requires approval by the AP supervisor.", out);
    expect(d.changed).toBe(true);
    expect(d.draft).toMatch(/120, which is not above the 250 approval limit/);
  });
  it("replaces a draft that says a supervisor must approve a below-limit amount", async () => {
    const { correctDraft } = await import("../src/lib/assist/thresholds");
    const wo = ["A maintenance supervisor approves every work order above 5,000 dollars in parts before release."];
    const out = applyThreshold("Escalate to human", "Work order WO-2325 needs 1,200 dollars in parts. Does a maintenance supervisor have to approve it before release?", wo);
    const d = correctDraft("According to SOP-114, a maintenance supervisor must approve work orders costing over 5,000 dollars in parts before release.", out);
    expect(d.changed).toBe(true);
  });
  it("keeps a draft that already says no approval is needed", async () => {
    const { correctDraft } = await import("../src/lib/assist/thresholds");
    const out = applyThreshold("Escalate to human", req, ap, "exceeds 250");
    const text = "The difference is 120 dollars, which does not require supervisor approval.";
    expect(correctDraft(text, out)).toEqual({ draft: text, changed: false });
  });
  it("does nothing when the code check did not change the decision", async () => {
    const { correctDraft } = await import("../src/lib/assist/thresholds");
    const out = applyThreshold("Escalate to human", "Carrier invoice 7781 is 400 dollars higher than its purchase order.", ap);
    expect(correctDraft("Anything", out).changed).toBe(false);
  });
});

describe("coverage recovery does not flip topics that only appear incidentally", () => {
  it("ignores a training room", () => {
    expect(findTopicEvidence("adapt_change_management", [{ name: "n.md", text: "The training room next to the dock office is used for forklift certification classes." }])).toBeNull();
    expect(findTopicEvidence("adapt_change_management", [{ name: "n.md", text: "New staff receive training on the order workflow before their first shift." }])).not.toBeNull();
  });
  it("ignores executive used as an adjective for a thing", () => {
    expect(findTopicEvidence("adapt_exec_sponsorship", [{ name: "n.md", text: "The executive parking spaces behind the building are reserved for visiting customers." }])).toBeNull();
    expect(findTopicEvidence("adapt_exec_sponsorship", [{ name: "n.md", text: "The executive sponsor meets the pilot team every two weeks." }])).not.toBeNull();
  });
  it("ignores a paper log as evidence of observability", () => {
    expect(findTopicEvidence("adopt_observability", [{ name: "n.md", text: "Product temperature is written on the paper receiving log for every pallet." }])).toBeNull();
    expect(findTopicEvidence("adopt_observability", [{ name: "n.md", text: "Activity logs in the billing system are kept for six months." }])).not.toBeNull();
  });
});

describe("draft that restates the approval rule", () => {
  it("replaces a below-limit Approve draft that restates the rule without placing this amount", async () => {
    const { correctDraft } = await import("../src/lib/assist/thresholds");
    const ap = ["Any invoice that differs from the purchase order by more than 250 dollars is held and approved by the AP supervisor before payment."];
    const out = applyThreshold("Escalate to human", "Carrier invoice 7802 is 120 dollars higher than its purchase order and has proof of delivery. Does the AP supervisor need to approve it?", ap, "held");
    expect(out).toMatchObject({ decision: "Approve", changed: true });
    const d = correctDraft("Carrier invoice 7802 is 120 dollars higher than its purchase order. According to the AP procedure, any invoice that differs from the purchase order by more than 250 dollars must be held and approved by the AP supervisor before payment.", out);
    expect(d.changed).toBe(true);
    expect(d.draft).toMatch(/120, which is not above the 250 approval limit/);
  });
  it("keeps a restated rule when the draft also says this amount is below the limit", async () => {
    const { correctDraft } = await import("../src/lib/assist/thresholds");
    const ap = ["Any invoice that differs from the purchase order by more than 250 dollars is held and approved by the AP supervisor before payment."];
    const out = applyThreshold("Escalate to human", "Carrier invoice 7802 is 120 dollars higher than its purchase order and has proof of delivery. Does the AP supervisor need to approve it?", ap, "held");
    const text = "Invoices that differ by more than 250 dollars must be held and approved, but this difference is below that limit.";
    expect(correctDraft(text, out)).toEqual({ draft: text, changed: false });
  });
});

describe("coverage recovery, second held-out pass", () => {
  it("ignores a log that people initial or file", () => {
    expect(findTopicEvidence("adopt_observability", [{ name: "n.md", text: "The manager initials the credit log, and the log is filed for one year." }])).toBeNull();
  });
  it("ignores budget approval as a security approval path", () => {
    expect(findTopicEvidence("adopt_security_compliance", [{ name: "n.md", text: "The clinic has set aside a small budget that managers can approve for a short trial of new office software." }])).toBeNull();
    expect(findTopicEvidence("adopt_security_compliance", [{ name: "n.md", text: "A formal review process for AI vendors has not been written yet; requests go to the IT manager case by case." }])).not.toBeNull();
  });
});

describe("threshold check when the request asks about review", () => {
  it("approves a below-limit amount when the request asks whether a reviewer must review it", () => {
    const rules = ["Appeals for services billed at least $10k are reviewed by the medical director before submission."];
    const out = applyThreshold("Escalate to human", "An appeal for a service billed at $9,999 is ready. Does the medical director need to review it before submission?", rules, "The service billed amount is below $10k, so the medical director must review it before submission.");
    expect(out).toMatchObject({ decision: "Approve", changed: true });
  });
});
