import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { normalizeAutoAudit, AutoAuditModelSchema } from "../src/lib/assist/schemas";
import { QUESTIONS } from "../src/lib/rubric";
import { alignDecision, cleanArtifactMarkdown } from "../src/lib/assist/cleanup";
import { fixKitFromModel } from "../src/lib/assist/fixkit";
import { FixKitModelSchema } from "../src/lib/assist/schemas";

const id = (i: number) => QUESTIONS[i].id;

describe("auto-audit: uncovered questions", () => {
  it("marks answers whose reason says 'Not covered by the documents' as not from the documents and sets them to 2", () => {
    const out = normalizeAutoAudit(AutoAuditModelSchema.parse({ answers: [
      { id: id(0), answer: 3, reason: "Covered by SOP" },
      { id: id(5), answer: 2, reason: "Not covered by the documents." },
      { id: id(7), answer: 3, reason: "Not covered by the documents." },
    ] }));
    expect(out[0]).toMatchObject({ answer: 3, fromDocument: true });
    expect(out[5]).toMatchObject({ answer: 2, fromDocument: false });
    expect(out[7]).toMatchObject({ answer: 2, fromDocument: false });
    expect(out.filter((a) => a.fromDocument)).toHaveLength(1);
  });
  it("respects covered=false from the model, including string values", () => {
    const out = normalizeAutoAudit(AutoAuditModelSchema.parse({ answers: [
      { id: id(1), answer: 4, reason: "Some text", covered: false },
      { id: id(2), answer: 4, reason: "Some text", covered: "false" },
      { id: id(3), answer: 4, reason: "SOP says exports are nightly", covered: true },
    ] }));
    expect(out[1]).toMatchObject({ answer: 2, fromDocument: false });
    expect(out[2]).toMatchObject({ answer: 2, fromDocument: false });
    expect(out[3]).toMatchObject({ answer: 4, fromDocument: true });
  });
  it("treats other 'not mentioned' phrasings as uncovered, in record form too", () => {
    const out = normalizeAutoAudit(AutoAuditModelSchema.parse({ answers: { [id(4)]: { answer: 5, reason: "The documents do not mention integrations." } } }));
    expect(out[4]).toMatchObject({ answer: 2, fromDocument: false });
  });
  it("replays the live production reply: 6 covered, 9 need review", () => {
    let live: { answers: { id: string; answer: number; reason: string }[] } | null = null;
    try { live = JSON.parse(readFileSync("/workspace/amplify-hackathon/phase6/smoke/auto-audit-response.json", "utf8")); } catch { /* fixture not on this machine */ }
    if (!live) return;
    const out = normalizeAutoAudit(AutoAuditModelSchema.parse({ answers: live.answers }));
    expect(out.filter((a) => a.fromDocument)).toHaveLength(6);
    for (const a of out.filter((x) => !x.fromDocument)) expect(a.answer).toBe(2);
  });
});

describe("fix kit cleanup", () => {
  const live = `# SOP-114 Work Order Exception Handling

## Approval
1. A maintenance supervisor approves every work order above $5,000 in parts before release.

## Human Review
1. Required: pilot gate

## Data Freshness
1. Investigate the cheapest way to lift ACCESS to 6/10.

## Escalation
1. Call the supervisor.`;
  it("removes internal scoring notes and the headings left empty", () => {
    const out = cleanArtifactMarkdown("sop", live);
    expect(out).not.toMatch(/pilot gate|ACCESS|6\/10/);
    expect(out).not.toMatch(/## Human Review/);
    expect(out).toMatch(/## Escalation/);
    expect(out).toMatch(/maintenance supervisor/);
  });
  it("keeps the document title when a subsection follows it", () => {
    expect(cleanArtifactMarkdown("sop", "# SOP-114\n\n## Purpose\nText")).toMatch(/^# SOP-114/);
  });
  it("cuts checklist weeks after week 4", () => {
    const md = "# Checklist\n\n## Week 4\n- [ ] Review\n\n## Week 5\n- [ ] Launch\n\n## Week 7\n- [ ] VP sign-off";
    const out = cleanArtifactMarkdown("pilotChecklist", md);
    expect(out).toMatch(/Week 4/);
    expect(out).not.toMatch(/Week [5-7]/);
  });
  it("replaces dimension codes in prose", () => {
    expect(cleanArtifactMarkdown("sop", "Improve ADOPT before the pilot.")).toBe("Improve Safety & ownership before the pilot.");
  });
  it("cleans the live production fix kit", () => {
    let resp: { artifacts: { key: string; title: string; markdown: string }[] } | null = null;
    try { resp = JSON.parse(readFileSync("/workspace/amplify-hackathon/phase6/smoke/fix-kit-response.json", "utf8")); } catch { /* not present */ }
    if (!resp) return;
    const m = Object.fromEntries(resp.artifacts.map((a) => [a.key, { title: a.title, markdown: a.markdown }]));
    const arts = fixKitFromModel(FixKitModelSchema.parse(m));
    for (const a of arts) expect(a.markdown).not.toMatch(/pilot gate|\bACCESS\b|6\/10/);
    expect(arts[2].markdown).not.toMatch(/Week [5-9]/);
    expect(arts[2].markdown).toMatch(/Week 4/);
  });
});

describe("sandbox decision alignment", () => {
  it("turns 'Request missing info' into 'Escalate to human' when the reason is an approval rule and nothing is missing", () => {
    const r = alignDecision("Request missing info", "A maintenance supervisor must approve work orders above 5,000 dollars in parts.", "Work order WO-2291 needs 6,400 dollars in parts. Can it be released?", "Please have a maintenance supervisor approve it.");
    expect(r).toEqual({ decision: "Escalate to human", changed: true });
  });
  it("keeps 'Request missing info' when something really is missing", () => {
    expect(alignDecision("Request missing info", "Proof of delivery is missing.", "Invoice has no proof of delivery", "Please send it.").decision).toBe("Request missing info");
    expect(alignDecision("Request missing info", "Supervisor approval needed", "Prior-auth packet is missing imaging date", "Please send the date.").decision).toBe("Request missing info");
  });
  it("leaves other decisions alone", () => {
    expect(alignDecision("Approve", "Within limits.", "routine", "ok").decision).toBe("Approve");
  });
});
