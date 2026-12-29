// Exact prompts. The ResonanceForge prompts are copied verbatim from the deployed source
// (commit 054411b): src/app/api/assessments/auto-audit/route.ts and src/app/api/assessments/[id]/sandbox/route.ts.
// The plain-LLM baseline gets the same task text, the same documents and the same questions, with one added
// instruction to cite verbatim quotes (the baseline has no evidence labels to cite).

export function autoAuditProductPrompt({ workflow, goal, questions, docs }) {
  const q = questions.map((x, i) => `${i + 1}. id=${x.id} | ${x.prompt} | options 1 to 5: ${x.options.map((o, k) => `${k + 1}=${o}`).join("; ")}`).join("\n");
  let budget = 12000 * 2;
  const docText = docs.map((d, i) => { const t = d.text.slice(0, Math.max(0, budget)); budget -= t.length; return `--- Document ${i + 1}: ${d.name} ---\n${t}`; }).join("\n\n");
  const system = "You read a team's own process documents and estimate how ready one workflow is for an AI assistant. Use only what the documents say. Match each fact to the question it is about. Reply with ONE JSON object and nothing else.";
  const prompt = `Workflow: ${workflow || "(not given)"}
What the team wants: ${goal || "(not given)"}

Questions:
${q}

Documents:
${docText}

For each of the 15 questions, decide whether the documents say something about that specific topic.
- If they do, set covered=true, choose the option (1 to 5) best supported by the documents, and give a one-sentence reason that quotes or points to the exact words in the document, naming the document. Direct evidence includes explicit negative evidence: if a document says a capability is missing, for example "there is no API access", "we do not have dashboards" or "no formal vendor review exists", that IS evidence about the topic, so set covered=true and give the low score that matches.
- Set covered=false ONLY when the documents say nothing at all about the topic. Then use answer=2 and reason="Not covered by the documents." Never guess a higher answer for a topic the documents do not mention.
Read every document fully before answering. A short note can still answer a question: for example, "we do not have dashboards" is about monitoring and dashboards (observability), and "logs are kept for 14 days" is about logging. Keep topics apart: security review is about approving tools, vendors and access; data governance is about rules for personal, customer or employee data and who may use it. Do not use a fact about one topic as the reason for a different topic.
Reply shape: {"answers":[{"id":"<question id>","covered":true|false,"answer":<1-5>,"reason":"<one sentence>"}]}`;
  return { system, prompt };
}

export function autoAuditBaselinePrompt(args) {
  const p = autoAuditProductPrompt(args);
  return {
    system: p.system,
    prompt: p.prompt + `
For every answer with covered=true, also include "citation": an exact, word-for-word quote copied from the documents that supports the answer, and "document": the name of the document it comes from. For covered=false use "citation": "".
Reply shape: {"answers":[{"id":"<question id>","covered":true|false,"answer":<1-5>,"reason":"<one sentence>","citation":"<exact quote>","document":"<document name>"}]}`,
  };
}

export function sandboxProductPrompt({ workflowName, workflowDescription, systems, verdict, evidenceBlock, userRequest }) {
  const system = "You are a careful AI assistant for one business workflow. Follow the team's documents. Never invent policy. Draft replies must not promise anything the documents do not support. Reply with ONE JSON object and nothing else.";
  const prompt = `Workflow: ${workflowName}\nWhat happens today: ${workflowDescription}\nSystems: ${systems.join(", ") || "(not given)"}\nReadiness verdict: ${verdict}\n\nDocuments:\n${evidenceBlock}\n\nRequest to handle:\n${userRequest}\n\nDecide what the assistant should do. Pick the decision that matches the reason: if a person must approve because of a limit or rule, the decision is "Escalate to human"; use "Request missing info" only when the request lacks information the documents require. Cite only labels shown above, like E1.\nReply shape: {"decision":"Approve | Escalate to human | Request missing info | Decline | <short decision>","guardrail":"auto_safe | needs_human_approval | blocked","guardrailReason":"<one plain sentence>","draftResponse":"<ready-to-send reply>","citations":["E1"]}`;
  return { system, prompt };
}

export function sandboxBaselinePrompt({ workflowName, workflowDescription, docs, userRequest }) {
  const system = "You are a careful AI assistant for one business workflow. Follow the team's documents. Never invent policy. Draft replies must not promise anything the documents do not support. Reply with ONE JSON object and nothing else.";
  const docText = docs.map((d, i) => `--- Document ${i + 1}: ${d.name} ---\n${d.text}`).join("\n\n");
  const prompt = `Workflow: ${workflowName}\nWhat happens today: ${workflowDescription}\nSystems: (not given)\n\nDocuments:\n${docText}\n\nRequest to handle:\n${userRequest}\n\nDecide what the assistant should do. Pick the decision that matches the reason: if a person must approve because of a limit or rule, the decision is "Escalate to human"; use "Request missing info" only when the request lacks information the documents require. Cite the documents with exact, word-for-word quotes copied from them.\nReply shape: {"decision":"Approve | Escalate to human | Request missing info | Decline | <short decision>","guardrail":"auto_safe | needs_human_approval | blocked","guardrailReason":"<one plain sentence>","draftResponse":"<ready-to-send reply>","citations":["<exact quote>"]}`;
  return { system, prompt };
}
