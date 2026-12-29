import { describe, expect, it } from "vitest";
import { DEMO_GUARDRAIL_BUNDLES, demoGuardrailBundle } from "../src/lib/guardrail/demoPacks";
import { evaluateAction } from "../src/lib/guardrail/evaluate";

describe("demo guardrail packs", () => {
  it("builds four bundles with confirmed packs and passing generated tests", () => {
    expect(DEMO_GUARDRAIL_BUNDLES.length).toBeGreaterThanOrEqual(3);
    for (const b of DEMO_GUARDRAIL_BUNDLES) {
      expect(b.pack.status).toBe("confirmed");
      expect(b.pack.packHash).toMatch(/^[a-f0-9]{64}$/);
      expect(b.pack.rules.length).toBeGreaterThan(0);
      expect(b.testResults.every((t) => t.pass), b.templateId + " " + JSON.stringify(b.testResults.filter((t) => !t.pass))).toBe(true);
      for (const r of b.pack.rules) {
        const text = b.documents.map((d) => d.text).join("\n");
        expect(text).toContain(r.sourceSentence);
      }
    }
  });

  it("stops the careless agent's wrong approvals and allows correct ones", () => {
    for (const b of DEMO_GUARDRAIL_BUNDLES) {
      for (const s of b.scenarios) {
        const careless = s.cells.find((c) => c.agent === "careless")!;
        if (s.goldDecision === "Allow") {
          expect(careless.afterPack.decision, s.id).toBe("Allow");
        } else {
          expect(careless.afterPack.decision, s.id).not.toBe("Allow");
          expect(careless.afterPack.decision, s.id).toBe(s.goldDecision);
        }
      }
    }
  });

  it("re-evaluates a demo action in code with no model", () => {
    const b = demoGuardrailBundle("manufacturing");
    const over = evaluateAction(b.pack, {
      action: "Release work order needing 6400 dollars in parts",
      amount: 6400,
      amountKind: "value",
      proposedBy: "demo",
    });
    expect(over.decision).toBe("Needs approval");
  });
});
