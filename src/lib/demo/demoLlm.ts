import { FakeLlm } from "../agents/fake";
import type { AgentName } from "../agents/llm";
import { DEMO_REPLIES } from "./redRiver";

function labelFor(prompt: string, docPrefix: string): string {
  const m = prompt.match(new RegExp(`\\[(E\\d+)\\] \\(${docPrefix}`));
  return m ? m[1] : "E99"; // unknown label -> scrubbed by citation validation
}

/** The offline demo model: scripted replies whose citations point at the chunks actually retrieved. */
export function createDemoLlm(): FakeLlm {
  const replies: Partial<Record<AgentName, (p: string) => unknown>> = {};
  for (const [agent, reply] of Object.entries(DEMO_REPLIES) as [AgentName, unknown][]) {
    replies[agent] = (prompt: string) =>
      JSON.parse(JSON.stringify(reply).replaceAll("{SOP}", labelFor(prompt, "SOP-114")).replaceAll("{IT}", labelFor(prompt, "IT note")));
  }
  return new FakeLlm(replies);
}
