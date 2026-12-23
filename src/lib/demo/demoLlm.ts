import { FakeLlm } from "../agents/fake";
import type { AgentName } from "../agents/llm";
import { DEMO_REPLIES } from "./redRiver";
import { demoTemplate, type DemoTemplate } from "./templates";

function labelFor(prompt: string, docPrefix: string): string {
  const escaped = docPrefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = prompt.match(new RegExp(`\\[(E\\d+)\\] \\(${escaped}`));
  return m ? m[1] : "E99"; // unknown label -> scrubbed by citation validation
}

/** The offline demo model: scripted replies whose citations point at the chunks actually retrieved. */
export function createDemoLlm(template: DemoTemplate = demoTemplate("manufacturing")): FakeLlm {
  const replies: Partial<Record<AgentName, (p: string) => unknown>> = {};
  const source = template.id === "manufacturing" ? DEMO_REPLIES : template.replies;
  for (const [agent, reply] of Object.entries(source) as [AgentName, unknown][]) {
    replies[agent] = (prompt: string) =>
      JSON.parse(JSON.stringify(reply)
        .replaceAll("{SOP}", labelFor(prompt, template.docPrefixes[0]))
        .replaceAll("{IT}", labelFor(prompt, template.docPrefixes[1]))
        .replaceAll("{D1}", labelFor(prompt, template.docPrefixes[0]))
        .replaceAll("{D2}", labelFor(prompt, template.docPrefixes[1])));
  }
  return new FakeLlm(replies);
}
