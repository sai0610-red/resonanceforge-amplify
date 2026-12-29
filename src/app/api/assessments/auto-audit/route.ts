import { costOf, priceTableFromEnv } from "@/lib/agents/ledger";
import { QUESTIONS } from "@/lib/rubric";
import { callAssistModel } from "@/lib/assist/model";
import { AutoAuditModelSchema, normalizeAutoAudit } from "@/lib/assist/schemas";
import { modelAnswerMap, recoverCoverage } from "@/lib/assist/coverage";
import { bearer, isMember, jsonError, quotaMessage, reserveAssist, settleAssist, UUID } from "@/lib/assist/server";
import { userClient } from "@/lib/server/backendStore";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_DOC_CHARS = 12000;

/** Doc-first auto-audit: propose 1-5 answers for the 15 questions from uploaded document text. */
export async function POST(request: Request) {
  const token = bearer(request);
  if (!token) return jsonError("Sign in to use auto-fill.", 401);
  let body: { orgId?: unknown; workflow?: unknown; goal?: unknown; documents?: unknown };
  try { body = await request.json(); } catch { return jsonError("Send JSON.", 400); }
  const orgId = typeof body.orgId === "string" ? body.orgId : "";
  if (!UUID.test(orgId)) return jsonError("Pick a workspace first.", 400);
  const workflow = String(body.workflow ?? "").trim().slice(0, 120);
  const goal = String(body.goal ?? "").trim().slice(0, 500);
  const docs = (Array.isArray(body.documents) ? body.documents : [])
    .map((d) => ({ name: String((d as { name?: unknown })?.name ?? "Document").slice(0, 160), text: String((d as { text?: unknown })?.text ?? "") }))
    .filter((d) => d.text.trim().length > 0)
    .slice(0, 3);
  if (docs.length === 0) return jsonError("Add at least one document to auto-fill the readiness check.", 400);

  const client = userClient(token);
  let reservation: string | undefined;
  try {
    if (!(await isMember(client, orgId))) return jsonError("Workspace not found, or you are not a member.", 404);
    const q = await reserveAssist(client, orgId, "auto_audit");
    if (!q.allowed) return jsonError(quotaMessage(q, "auto_audit"), 429);
    reservation = q.reservation;

    const questions = QUESTIONS.map((x, i) => `${i + 1}. id=${x.id} | ${x.prompt} | options 1 to 5: ${x.options.map((o, k) => `${k + 1}=${o}`).join("; ")}`).join("\n");
    let budget = MAX_DOC_CHARS * 2;
    const docText = docs.map((d, i) => { const t = d.text.slice(0, Math.max(0, budget)); budget -= t.length; return `--- Document ${i + 1}: ${d.name} ---\n${t}`; }).join("\n\n");
    const system = "You read a team's own process documents and estimate how ready one workflow is for an AI assistant. Use only what the documents say. Match each fact to the question it is about. Reply with ONE JSON object and nothing else.";
    const prompt = `Workflow: ${workflow || "(not given)"}
What the team wants: ${goal || "(not given)"}

Questions:
${questions}

Documents:
${docText}

For each of the 15 questions, decide whether the documents say something about that specific topic.
- If they do, set covered=true, choose the option (1 to 5) best supported by the documents, and give a one-sentence reason that quotes or points to the exact words in the document, naming the document. Direct evidence includes explicit negative evidence: if a document says a capability is missing, for example "there is no API access", "we do not have dashboards" or "no formal vendor review exists", that IS evidence about the topic, so set covered=true and give the low score that matches.
- Set covered=false ONLY when the documents say nothing at all about the topic. Then use answer=2 and reason="Not covered by the documents." Never guess a higher answer for a topic the documents do not mention.
A topic is covered when the documents describe how the work is done, even if they do not use the question's words: exports, CSV files, downloads, portals or reporting connections, and typing or copying by hand, are about system connections (APIs) and tool integrations; when files are exported, downloaded or refreshed (overnight, each morning, at a clock time) is about data freshness; logs, dashboards and monitoring are about observability; approvals, supervisors, review folders and sign-off are about human review. Read every document fully before answering. A short note can still answer a question: for example, "we do not have dashboards" is about monitoring and dashboards (observability), and "logs are kept for 14 days" is about logging. Keep topics apart: security review is about approving tools, vendors and access; data governance is about rules for personal, customer or employee data and who may use it. Do not use a fact about one topic as the reason for a different topic.
Reply shape: {"answers":[{"id":"<question id>","covered":true|false,"answer":<1-5>,"reason":"<one sentence>"}]}`;
    const res = await callAssistModel({ system, prompt, schema: AutoAuditModelSchema, maxOutputTokens: 2000 });
    // Code checks coverage: a question the model marked not covered is restored when the documents
    // contain a sentence about that topic.
    const answers = recoverCoverage(normalizeAutoAudit(res.data), docs, modelAnswerMap(res.data));
    await settleAssist(client, reservation, true);
    return Response.json({
      answers,
      fromDocuments: answers.filter((a) => a.fromDocument).length,
      needsReview: answers.filter((a) => !a.fromDocument).map((a) => a.id),
      usage: res.usage,
      estimatedCostUsd: costOf(res.usage, priceTableFromEnv()),
      latencyMs: res.latencyMs,
      modelId: res.modelId,
      quota: { used: q.used, limit: q.limit },
    });
  } catch (err) {
    await settleAssist(client, reservation, false);
    console.error(JSON.stringify({ level: "error", event: "auto_audit_failed", message: (err as Error).message }));
    return jsonError("Auto-fill did not finish. Try again in a moment, or answer the questions yourself.", 502);
  }
}
