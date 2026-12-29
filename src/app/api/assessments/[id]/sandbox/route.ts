import { costOf, priceTableFromEnv } from "@/lib/agents/ledger";
import { callAssistModel } from "@/lib/assist/model";
import { enforceGuardrail, normalizeGuardrail, SandboxModelSchema } from "@/lib/assist/schemas";
import { bearer, evidenceBlock, jsonError, keepCitations, loadAssessment, quotaMessage, reserveAssist, retrieveEvidence, settleAssist, UUID } from "@/lib/assist/server";
import { alignDecision } from "@/lib/assist/cleanup";
import { applyThreshold, correctDraft } from "@/lib/assist/thresholds";
import { userClient } from "@/lib/server/backendStore";
import { loadPack, evaluateAction } from "@/lib/guardrail/store";
import { mergeWithSandbox } from "@/lib/guardrail/evaluate";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Test-drive the AI assistant on one request, grounded in the assessment's documents. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return jsonError("Unknown assessment.", 404);
  const token = bearer(request);
  if (!token) return jsonError("Sign in to test-drive the assistant.", 401);
  let body: { request?: unknown };
  try { body = await request.json(); } catch { return jsonError("Send JSON.", 400); }
  const userRequest = String(body.request ?? "").trim();
  if (userRequest.length < 3) return jsonError("Type a request to test, for example a customer question.", 400);
  if (userRequest.length > 1000) return jsonError("Keep the request under 1,000 characters.", 413);

  const client = userClient(token);
  let reservation: string | undefined;
  try {
    const a = await loadAssessment(client, id);
    if (!a) return jsonError("Assessment not found, or you are not a member of its workspace.", 404);
    const report = a.report as { verdict?: string } | null;
    const verdict = report?.verdict ?? a.verdict ?? "Not assessed";
    const q = await reserveAssist(client, a.orgId, "sandbox");
    if (!q.allowed) return jsonError(quotaMessage(q, "sandbox"), 429);
    reservation = q.reservation;

    const hits = await retrieveEvidence(client, id, `${userRequest} ${a.workflowName}`, 6);
    const system = "You are a careful AI assistant for one business workflow. Follow the team's documents. Never invent policy. Draft replies must not promise anything the documents do not support. Reply with ONE JSON object and nothing else.";
    const prompt = `Workflow: ${a.workflowName}\nWhat happens today: ${a.workflowDescription}\nSystems: ${a.systems.join(", ") || "(not given)"}\nReadiness verdict: ${verdict}\n\nDocuments:\n${evidenceBlock(hits)}\n\nRequest to handle:\n${userRequest}\n\nDecide what the assistant should do. Pick the decision that matches the reason: if a person must approve because of a limit or rule, the decision is "Escalate to human"; use "Request missing info" only when the request lacks information the documents require. Cite only labels shown above, like E1.\nReply shape: {"decision":"Approve | Escalate to human | Request missing info | Decline | <short decision>","guardrail":"auto_safe | needs_human_approval | blocked","guardrailReason":"<one plain sentence>","draftResponse":"<ready-to-send reply>","citations":["E1"]}`;
    const res = await callAssistModel({ system, prompt, schema: SandboxModelSchema, maxOutputTokens: 1200 });
    const cites = keepCitations(res.data.citations ?? [], hits);
    const aligned = alignDecision(res.data.decision, res.data.guardrailReason ?? "", userRequest, res.data.draftResponse).decision;
    // Code compares the request amount with any approval limit written in the documents.
    // Limits are read from every stored chunk, not only the retrieved ones, so a limit is not missed.
    const allChunks = await client.from("evidence_chunks").select("text").eq("assessment_id", id).limit(200);
    const ruleTexts = allChunks.error || !allChunks.data?.length ? hits.map((h) => h.text) : (allChunks.data as { text: string }[]).map((c) => c.text);
    const threshold = applyThreshold(aligned, userRequest, ruleTexts, res.data.guardrailReason ?? "");
    const g = enforceGuardrail(normalizeGuardrail(res.data.guardrail), verdict);
    // If a confirmed Guardrail Pack exists, it may make the decision stricter, never looser.
    let decision = threshold.decision;
    let guardrailPack: { decision: string; firedRules: unknown; packVersion: number; packHash: string } | undefined;
    try {
      const loaded = await loadPack(client, id);
      if (loaded && loaded.pack.status === "confirmed") {
        const packResult = evaluateAction(loaded.pack, {
          action: userRequest,
          proposedBy: "sandbox",
        });
        const merged = mergeWithSandbox(decision, packResult);
        decision = merged.decision;
        guardrailPack = {
          decision: packResult.decision,
          firedRules: packResult.firedRules,
          packVersion: packResult.packVersion,
          packHash: packResult.packHash,
        };
      }
    } catch { /* pack check is best-effort; sandbox still returns the threshold result */ }

    await settleAssist(client, reservation, true);
    return Response.json({
      request: userRequest,
      decision,
      guardrail: g.guardrail,
      guardrailReason: [threshold.changed ? threshold.reason : res.data.guardrailReason, threshold.changed ? res.data.guardrailReason : null, g.note].filter(Boolean).join(" "),
      draftResponse: correctDraft(res.data.draftResponse, threshold).draft,
      citations: cites.kept,
      citationsDropped: cites.dropped,
      evidence: Object.fromEntries(hits.map((h) => [h.label, { documentName: h.documentName, ordinal: h.ordinal, text: h.text }])),
      verdict,
      usage: res.usage,
      estimatedCostUsd: costOf(res.usage, priceTableFromEnv()),
      latencyMs: res.latencyMs,
      modelId: res.modelId,
      quota: { used: q.used, limit: q.limit },
      source: "bedrock",
      ...(guardrailPack ? { guardrailPack } : {}),
    });
  } catch (err) {
    await settleAssist(client, reservation, false);
    console.error(JSON.stringify({ level: "error", event: "sandbox_failed", message: (err as Error).message }));
    return jsonError("The test-drive did not finish. Try again in a moment.", 502);
  }
}
