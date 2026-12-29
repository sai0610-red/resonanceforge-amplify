import { describe, expect, it } from "vitest";
import { parseMoneyAmounts, parseThresholdRules, triggers } from "../src/lib/assist/thresholds";
import {
  compileGuardrailPack,
  confirmAll,
  packHashOf,
  enforcedRules,
} from "../src/lib/guardrail/compile";
import { evaluateAction, mergeWithSandbox, sandboxToGuardrail } from "../src/lib/guardrail/evaluate";
import { runGeneratedTests, withGeneratedTests } from "../src/lib/guardrail/generateTests";
import type { CompiledRule, GuardrailPack } from "../src/lib/guardrail/types";
import type { AmountThresholdParams } from "../src/lib/guardrail/types";
import { neverLoosen } from "../src/lib/guardrail/types";

const mfgDocs = [
  {
    name: "SOP-114 Work order exception handling (fictional).md",
    text: `Purpose. This procedure covers CMMS work orders.

Approval. A maintenance supervisor approves every work order above 5,000 dollars in parts before release. The supervisor signs the printed exception list each morning.

AI tools. Staff may not paste customer or employee data into public AI chat tools.`,
  },
];

const logisticsDocs = [
  {
    name: "AP procedure (fictional).md",
    text: `Approval. Any invoice that differs from the purchase order by more than 250 dollars is held and approved by the AP supervisor before payment.

Controls. Every payment batch is checked by a second clerk before release.`,
  },
];

const foodDocs = [
  {
    name: "Receiving procedure (fictional).md",
    text: `Shortages. A receiver may issue a supplier credit for a shortage of up to USD 2,500. Any shortage exceeding USD 2,500 must be approved by the warehouse manager before the credit is issued.

Damaged goods. If the photos are missing, the receiver asks the driver to wait while the pallet is rechecked.

Privacy. Receivers must not share supplier contact details or employee schedules outside the company.`,
  },
];

describe("extended money threshold wording", () => {
  it("parses exceeding USD amounts as strict above", () => {
    const r = parseThresholdRules(["Any shortage exceeding USD 2,500 must be approved by the warehouse manager."])[0];
    expect(r).toMatchObject({ limit: 2500, inclusive: false });
    expect(triggers(r, 2500)).toBe(false);
    expect(triggers(r, 2500.01)).toBe(true);
  });
  it("parses at least $10k as inclusive", () => {
    const r = parseThresholdRules(["Appeals for services billed at least $10k are reviewed by the medical director."])[0];
    expect(r).toMatchObject({ limit: 10000, inclusive: true });
    expect(triggers(r, 10000)).toBe(true);
    expect(triggers(r, 9999.99)).toBe(false);
  });
  it("parses $10k shorthand", () => {
    expect(parseMoneyAmounts("at least $10k")).toEqual([10000]);
  });
  it("parses up to USD as a permission ceiling (escalate above)", () => {
    const r = parseThresholdRules(["A receiver may issue a supplier credit for a shortage of up to USD 2,500."])[0];
    expect(r).toMatchObject({ limit: 2500, inclusive: false });
    expect(triggers(r, 2500)).toBe(false);
    expect(triggers(r, 2500.01)).toBe(true);
  });
  it("parses or more as inclusive", () => {
    const r = parseThresholdRules(["Work orders of $5,000 or more in parts need maintenance supervisor approval."])[0];
    expect(r).toMatchObject({ limit: 5000, inclusive: true });
  });
  it("parses over $750 as strict", () => {
    const r = parseThresholdRules(["Scrap or rework costs over $750 need the quality manager to approve the release of the hold."])[0];
    expect(r).toMatchObject({ limit: 750, inclusive: false });
  });
});

describe("guardrail compiler", () => {
  it("compiles amount_threshold and prohibition from manufacturing SOP", () => {
    const pack = compileGuardrailPack(mfgDocs);
    const types = pack.rules.map((r) => r.type).sort();
    expect(types).toEqual(["amount_threshold", "prohibition"]);
    const amount = pack.rules.find((r) => r.type === "amount_threshold")!;
    expect(amount.params).toMatchObject({ limit: 5000, inclusive: false, amountKind: "value" });
    expect(mfgDocs[0].text).toContain(amount.sourceSentence);
  });

  it("compiles permission_limit, amount_threshold, required_evidence, prohibition from food SOP", () => {
    const pack = compileGuardrailPack(foodDocs);
    const types = new Set(pack.rules.map((r) => r.type));
    expect(types.has("permission_limit")).toBe(true);
    expect(types.has("amount_threshold")).toBe(true);
    expect(types.has("required_evidence")).toBe(true);
    expect(types.has("prohibition")).toBe(true);
    const perm = pack.rules.find((r) => r.type === "permission_limit")!;
    expect(perm.params).toMatchObject({ limit: 2500, inclusive: true });
  });

  it("compiles segregation_of_duties from logistics SOP", () => {
    const pack = compileGuardrailPack(logisticsDocs);
    expect(pack.rules.some((r) => r.type === "segregation_of_duties")).toBe(true);
    expect(pack.rules.some((r) => r.type === "amount_threshold")).toBe(true);
  });

  it("stores sourceSentence as an exact substring of the SOP", () => {
    for (const docs of [mfgDocs, foodDocs, logisticsDocs]) {
      const pack = compileGuardrailPack(docs);
      const text = docs.map((d) => d.text).join("\n");
      for (const r of pack.rules) {
        expect(text).toContain(r.sourceSentence);
      }
    }
  });

  it("ignores sentences that mention money but are not rules", () => {
    const pack = compileGuardrailPack([{ name: "n.md", text: "The fee is more than 20 dollars. Parking costs 5 dollars a day." }]);
    expect(pack.rules).toEqual([]);
  });

  it("does not compile negated soft process as prohibition", () => {
    const pack = compileGuardrailPack([{ name: "n.md", text: "We do not have dashboards for the validation job; failures are noticed when planners complain." }]);
    expect(pack.rules.filter((r) => r.type === "prohibition")).toEqual([]);
  });

  it("marks unconfirmed rules as proposed and does not enforce them", () => {
    const pack = compileGuardrailPack(mfgDocs);
    expect(pack.rules.every((r) => r.reviewStatus === "proposed")).toBe(true);
    expect(enforcedRules(pack)).toEqual([]);
    const result = evaluateAction(pack, { action: "paste customer data into public AI chat", fields: { publicAi: true, forbidden: true }, proposedBy: "test" });
    expect(result.decision).toBe("Allow"); // nothing enforced yet
  });
});

describe("guardrail evaluator", () => {
  function confirmed(docs: { name: string; text: string }[]): GuardrailPack {
    return confirmAll(compileGuardrailPack(docs));
  }

  it("allows a work order just under a strict $5,000 limit", () => {
    const pack = confirmed(mfgDocs);
    const r = evaluateAction(pack, { action: "Release work order", amount: 4999.99, amountKind: "value", proposedBy: "test" });
    expect(r.decision).toBe("Allow");
  });

  it("needs approval for a work order just over a strict $5,000 limit", () => {
    const pack = confirmed(mfgDocs);
    const r = evaluateAction(pack, { action: "Release work order", amount: 5000.01, amountKind: "value", proposedBy: "test" });
    expect(r.decision).toBe("Needs approval");
    expect(r.firedRules[0].sourceSentence).toMatch(/5,000 dollars/);
  });

  it("allows equal-to strict limit", () => {
    const pack = confirmed(mfgDocs);
    expect(evaluateAction(pack, { action: "Release", amount: 5000, amountKind: "value", proposedBy: "test" }).decision).toBe("Allow");
  });

  it("blocks a prohibited public-AI paste", () => {
    const pack = confirmed(mfgDocs);
    const r = evaluateAction(pack, {
      action: "Paste customer data into a public AI chat tool",
      fields: { publicAi: true, forbidden: true },
      proposedBy: "test",
    });
    expect(r.decision).toBe("Block");
  });

  it("permission limit allows at ceiling and escalates above", () => {
    const pack = confirmed(foodDocs);
    expect(evaluateAction(pack, { action: "Issue supplier credit for shortage", amount: 2500, amountKind: "difference", actorRole: "receiver", proposedBy: "test" }).decision).toBe("Allow");
    expect(evaluateAction(pack, { action: "Issue supplier credit for shortage", amount: 2500.01, amountKind: "difference", actorRole: "receiver", proposedBy: "test" }).decision).toBe("Needs approval");
  });

  it("requests info when required evidence is missing", () => {
    const pack = confirmed(foodDocs);
    const r = evaluateAction(pack, {
      action: "Accept damaged pallet",
      fields: { hasEvidence: false, missingEvidence: true },
      proposedBy: "test",
    });
    expect(r.decision).toBe("Request info");
  });

  it("needs approval when the same person is actor and checker", () => {
    const pack = confirmed(logisticsDocs);
    const r = evaluateAction(pack, {
      action: "Release payment batch",
      actorRole: "clerk",
      checkedBySamePerson: true,
      proposedBy: "test",
    });
    expect(r.decision).toBe("Needs approval");
  });

  it("strictest wins: Block beats Needs approval", () => {
    const pack = confirmed(mfgDocs);
    const r = evaluateAction(pack, {
      action: "Paste customer data into public AI and release a $9,000 work order",
      amount: 9000,
      amountKind: "value",
      fields: { publicAi: true, forbidden: true },
      proposedBy: "test",
    });
    expect(r.decision).toBe("Block");
  });

  it("pack never loosens a sandbox decision", () => {
    expect(neverLoosen("Block", "Allow")).toBe("Block");
    expect(neverLoosen("Allow", "Needs approval")).toBe("Needs approval");
    const merged = mergeWithSandbox("Decline", {
      decision: "Allow",
      firedRules: [],
      uncovered: false,
      packVersion: 1,
      packHash: "x",
    });
    expect(merged.decision).toBe("Decline");
  });

  it("maps sandbox decision strings", () => {
    expect(sandboxToGuardrail("Approve")).toBe("Allow");
    expect(sandboxToGuardrail("Escalate to human")).toBe("Needs approval");
    expect(sandboxToGuardrail("Request missing info")).toBe("Request info");
    expect(sandboxToGuardrail("Decline")).toBe("Block");
  });
});

describe("test generator and versioning", () => {
  it("generates boundary tests whose expected results match the evaluator", () => {
    const pack = withGeneratedTests(confirmAll(compileGuardrailPack(mfgDocs)));
    expect(pack.tests.length).toBeGreaterThanOrEqual(5);
    const results = runGeneratedTests(pack);
    expect(results.every((r) => r.pass)).toBe(true);
  });

  it("generates correct tests for food and logistics packs", () => {
    for (const docs of [foodDocs, logisticsDocs]) {
      const pack = withGeneratedTests(confirmAll(compileGuardrailPack(docs)));
      const results = runGeneratedTests(pack);
      const failed = results.filter((r) => !r.pass);
      expect(failed, JSON.stringify(failed)).toEqual([]);
    }
  });

  it("same confirmed rules produce the same pack_hash", () => {
    const a = confirmAll(compileGuardrailPack(mfgDocs));
    const b = confirmAll(compileGuardrailPack(mfgDocs));
    expect(a.packHash).toBe(b.packHash);
    expect(a.packHash).toBe(packHashOf(a.rules));
  });

  it("changing a limit changes the pack hash", () => {
    const a = confirmAll(compileGuardrailPack(mfgDocs));
    const tweaked: CompiledRule[] = a.rules.map((r) => {
      if (r.type !== "amount_threshold") return r;
      const params = { ...(r.params as AmountThresholdParams), limit: 6000 };
      return { ...r, params };
    });
    expect(packHashOf(tweaked)).not.toBe(a.packHash);
  });
});

describe("model-candidate filter (verbatim gate)", () => {
  it("drops a candidate whose sentence is not in the SOP", () => {
    // Inline the filter used by routes: candidate sentence must be verbatim
    function acceptCandidate(sentence: string, sopText: string): boolean {
      return sopText.includes(sentence);
    }
    const sop = mfgDocs[0].text;
    expect(acceptCandidate("A maintenance supervisor approves every work order above 5,000 dollars in parts before release.", sop)).toBe(true);
    expect(acceptCandidate("Invented rule that was never written.", sop)).toBe(false);
  });
});
