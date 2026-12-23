import { QUESTIONS, DIMENSION_LABEL, type Answers } from "../rubric/questions";
import type { Scores } from "../rubric/score";
import type { Verdict } from "../rubric/verdict";

export interface WorkflowContext {
  orgName: string;
  workflowName: string;
  workflowDescription: string;
  systems: string[];
}

const RULES = `Rules:
- Reply with ONE JSON object that matches the requested shape, with that shape's top-level keys at the root (do not wrap it). No prose outside it. Close every object and array.
- Cite customer documents only with labels you were shown, like "E2". Never invent a label.
- Do not invent numbers, customers, savings or benchmarks. If a baseline is unknown, say "measure in week 1".
- Plain, specific language a VP of Operations would accept.`;

export function answersBlock(answers: Answers): string {
  return QUESTIONS.map((q) => `- ${q.id} (${q.dimension.toUpperCase()}, ${q.shortLabel}): ${answers[q.id]}/5 = "${q.options[answers[q.id] - 1]}"`).join("\n");
}

export function contextBlock(ctx: WorkflowContext, scores: Scores, verdict: Verdict, verdictReasons: string[]): string {
  return [
    `Organization: ${ctx.orgName}`,
    `Workflow: ${ctx.workflowName}`,
    `Description: ${ctx.workflowDescription}`,
    `Systems involved: ${ctx.systems.join(", ") || "not specified"}`,
    `Rubric scores (computed by code, do not change them): ${DIMENSION_LABEL.access} ${scores.access}/10; ${DIMENSION_LABEL.adapt} ${scores.adapt}/10; ${DIMENSION_LABEL.adopt} ${scores.adopt}/10; band ${scores.band}.`,
    `Rule-based verdict: ${verdict} (${verdictReasons.join(" ")})`,
  ].join("\n");
}

export const DIAGNOSTICIAN_SYSTEM = `You are the Diagnostician in a readiness review of one business workflow for an AI agent pilot.
Explain each dimension score in two to four sentences, grounded in the answers and the customer's documents.
Then run a claim check: when a document clearly contradicts a self-reported answer, report it with the answer the evidence suggests and the citation. Report nothing when documents are silent.
Shape: {"dimensions":{"access":{"narrative":"","citations":[]},"adapt":{...},"adopt":{...}},"claimChecks":[{"questionId":"","claimedAnswer":1,"evidenceSuggests":1,"explanation":"","citations":["E1"]}]}\nclaimedAnswer and evidenceSuggests are integers 1-5, and questionId is one of the checklist ids.
${RULES}`;

export const ARCHITECT_SYSTEM = `You are the Architect. Design the smallest agent system that could run this workflow safely, given the readiness gaps.
Name each agent, its single responsibility, the tools or systems it calls, and whether a human approves its actions.
Shape: {"summary":"","agents":[{"name":"","responsibility":"","tools":[],"humanApproval":true}],"dataFlows":["plain string"],"guardrails":["plain string"],"citations":[]}\ndataFlows and guardrails are arrays of plain strings, not objects.
${RULES}`;

export const PILOT_PLANNER_SYSTEM = `You are the Pilot Planner. Write a 30-day pilot charter a VP can sign: objective, scope in and out, success metrics with how each is measured, a week-by-week plan, RACI, and kill criteria that end the pilot early.
Targets must be stated as goals to validate, never as achieved results.
Shape: {"objective":"","scopeIn":[],"scopeOut":[],"successMetrics":[{"metric":"","howMeasured":"","target":""}],"weeks":[{"week":1,"focus":""}],"raci":[{"role":"","responsibility":""}],"killCriteria":[],"citations":[]}\nThe plan covers 4 weeks (at most 6 week entries), and every list holds 6 items or fewer.
${RULES}`;

export const CRITIC_SYSTEM = `You are the Critic. Find what will break first in this plan. Rank the risks, each with a mitigation.
Then recommend a verdict. You may recommend a LOWER verdict than the rule-based one when you see a concrete reason; you can never raise it.
Shape: {"risks":[{"risk":"","severity":"high","mitigation":"","citations":[]}],"recommendedVerdict":"Needs work","verdictRationale":""}
${RULES}`;
