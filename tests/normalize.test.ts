
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { normalizeAgentOutput, toText } from "../src/lib/agents/normalize";
import { ArchitectureSchema, CritiqueSchema, DiagnosisSchema, PilotCharterSchema } from "../src/lib/agents/schemas";
import { extractJson } from "../src/lib/agents/llm";

const schemaFor = { diagnostician: DiagnosisSchema, architect: ArchitectureSchema, pilot_planner: PilotCharterSchema, critic: CritiqueSchema } as const;

describe("normalizeAgentOutput (shapes seen in live Nova Lite replies)", () => {
  const dir = join(__dirname, "fixtures", "nova-lite");
  const files = readdirSync(dir).filter((f) => f.endsWith(".json"));
  it("has recorded fixtures", () => { expect(files.length).toBeGreaterThan(0); });
  it.each(files)("%s passes its schema after normalization", (f) => {
    const rec = JSON.parse(readFileSync(join(dir, f), "utf8")) as { agent: keyof typeof schemaFor; text: string };
    const parsed = schemaFor[rec.agent].safeParse(normalizeAgentOutput(rec.agent, extractJson(rec.text)));
    expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues)).toBe(true);
  });

  it("turns flow and guardrail objects into strings", () => {
    expect(toText({ from: "Intake", to: "Fixer", description: "failed orders" })).toBe("Intake -> Fixer: failed orders");
    expect(toText({ description: "Human approval above $5,000", citations: ["E1"] })).toBe("Human approval above $5,000");
  });

  it("keeps at most six weeks and numbers them", () => {
    const out = normalizeAgentOutput("pilot_planner", { weeks: Array.from({ length: 9 }, (_, i) => ({ week: i + 3, focus: "x" })) }) as { weeks: { week: number }[] };
    expect(out.weeks.map((w) => w.week)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it("does not invent missing content", () => {
    const out = normalizeAgentOutput("critic", { risks: [] });
    expect(CritiqueSchema.safeParse(out).success).toBe(false);
  });

  it("maps severity words and numeric strings", () => {
    const out = normalizeAgentOutput("critic", { risks: [{ risk: "r", severity: "Critical", mitigation: "m" }], recommendedVerdict: "needs work", verdictRationale: "" }) as { risks: { severity: string }[]; recommendedVerdict: string };
    expect(out.risks[0].severity).toBe("high");
    expect(out.recommendedVerdict).toBe("Needs work");
    const d = normalizeAgentOutput("diagnostician", { claimChecks: [{ questionId: "access_data_quality", claimedAnswer: "2", evidenceSuggests: 7, explanation: "e", citations: "E1" }] }) as { claimChecks: { claimedAnswer: number; evidenceSuggests: number; citations: string[] }[] };
    expect(d.claimChecks[0]).toMatchObject({ claimedAnswer: 2, evidenceSuggests: 5, citations: ["E1"] });
  });
});
