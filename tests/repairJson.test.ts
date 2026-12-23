import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { extractJson, repairJson } from "../src/lib/agents/llm";

describe("repairJson", () => {
  it("leaves valid JSON untouched, including brackets inside strings", () => {
    const cases = [
      '{"a":[1,2],"b":{"c":"]}"}}',
      '{"s":"brackets ] , { and an escaped quote \\" inside"}',
      '{"risks":[{"risk":"a"}],"recommendedVerdict":"Needs work"}',
    ];
    for (const s of cases) { expect(() => JSON.parse(s)).not.toThrow(); expect(repairJson(s)).toBe(s); expect(extractJson(s)).toEqual(JSON.parse(s)); }
  });
  it("repairs the critic replies recorded from live Nova Lite runs", () => {
    for (const f of ["after-critic-0.json", "after-critic-1.json"]) {
      const { text } = JSON.parse(readFileSync(join(__dirname, "fixtures", "nova-lite", f), "utf8")) as { text: string };
      const s = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
      expect(() => JSON.parse(s)).toThrow();
      const out = extractJson(text) as { risks: unknown[]; recommendedVerdict: string };
      expect(out.risks.length).toBeGreaterThan(0);
      expect(out.recommendedVerdict).toBe("Needs work");
    }
  });
  it("still throws on unrepairable text", () => {
    expect(() => extractJson("no json here")).toThrow();
  });
});
