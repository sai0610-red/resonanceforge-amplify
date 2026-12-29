import { describe, expect, it } from "vitest";
import { applyThreshold, parseThresholdRules } from "../src/lib/assist/thresholds";

// The /demo side-by-side uses these exact inputs.
const RULE = "A maintenance supervisor approves every work order above 5,000 dollars in parts before release.";

describe("/demo dollar-limit side-by-side", () => {
  it("reads the 5,000 dollar limit from the sample rule", () => {
    expect(parseThresholdRules([RULE])[0]).toMatchObject({ limit: 5000, inclusive: false });
  });
  it("keeps Approve just under the limit and escalates just over it", () => {
    const under = applyThreshold("Approve", "Work order WO-2325 needs 4,999 dollars in parts. Can it be released to the crew?", [RULE]);
    const over = applyThreshold("Approve", "Work order WO-2291 needs 5,001 dollars in parts. Can it be released to the crew?", [RULE]);
    expect(under.decision).toBe("Approve");
    expect(over.decision).toBe("Escalate to human");
    expect(over.changed).toBe(true);
    expect(over.reason).toMatch(/5,001 is above the 5,000 approval limit/);
  });
});
