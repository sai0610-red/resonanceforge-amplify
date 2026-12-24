import { costOf, priceTableFromEnv } from "@/lib/agents/ledger";
import { callAssistModel } from "@/lib/assist/model";
import { FixKitModelSchema } from "@/lib/assist/schemas";
import { bearer, evidenceBlock, jsonError, loadAssessment, quotaMessage, reserveAssist, retrieveEvidence, settleAssist, UUID } from "@/lib/assist/server";
import { fixKitFromModel } from "@/lib/assist/fixkit";
import { QUESTION_BY_ID, describeMove, type Move } from "@/lib/rubric";
import { userClient } from "@/lib/server/backendStore";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Instant Fix Kit: SOP draft, IT/security access request email, 30-day pilot checklist. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return jsonError("Unknown assessment.", 404);
  const token = bearer(request);
  if (!token) return jsonError("Sign in to build a fix kit.", 401);

  const client = userClient(token);
  let reservation: string | undefined;
  try {
    const a = await loadAssessment(client, id);
    if (!a) return jsonError("Assessment not found, or you are not a member of its workspace.", 404);
    const report = a.report as null | {
      verdict?: string;
      verdictReasons?: string[];
      gapToGo?: { moves?: Move[] };
      diagnosis?: { claimChecks?: { questionId: string; explanation: string }[] };
      pilotCharter?: { weeks?: { week: number; focus: string }[]; killCriteria?: string[] };
    };
    if (!report) return jsonError("Run the assessment first, then build the fix kit.", 409);
    const q = await reserveAssist(client, a.orgId, "fix_kit");
    if (!q.allowed) return jsonError(quotaMessage(q, "fix_kit"), 429);
    reservation = q.reservation;

    const hits = await retrieveEvidence(client, id, `${a.workflowName} approval procedure review`, 6);
    const gaps = (report.gapToGo?.moves ?? []).map((m) => { const q = QUESTION_BY_ID.get(m.questionId); return `- ${describeMove(m)}${q ? " (question: " + q.prompt + ")" : ""}`; }).join("\n") || "- none listed";
    const claims = (report.diagnosis?.claimChecks ?? []).map((c) => `- ${c.questionId}: ${c.explanation}`).join("\n") || "- none";
    const system = "You write practical business documents in plain English for operations staff preparing an AI pilot. Base facts on the team's documents; mark anything unknown as [fill in]. Never copy internal scoring words such as ACCESS, ADAPT, ADOPT, scores out of 10, effort, or pilot gate. Reply with ONE JSON object and nothing else. Markdown values must be plain Markdown strings.";
    const prompt = `Organization: ${a.orgName}\nWorkflow: ${a.workflowName}\nWhat happens today: ${a.workflowDescription}\nSystems: ${a.systems.join(", ") || "(not given)"}\nVerdict: ${report.verdict ?? a.verdict}\nReasons:\n${(report.verdictReasons ?? []).map((r) => `- ${r}`).join("\n")}\nGaps to fix:\n${gaps}\nClaim check findings:\n${claims}\n\nDocuments:\n${evidenceBlock(hits)}\n\nWrite three artifacts:\n1. sop: a cleaned-up standard operating procedure for this workflow that closes the claim check findings and gaps, with numbered steps, approvals and records. Keep the steps the documents already have, add the missing steps in plain words, and do not repeat sections.\n2. accessRequestEmail: a ready-to-send email to IT / security asking for access, naming each system and the business owner and technology owner needed. Ask for read-only access to every system by default; ask for write access only if the documents explicitly say the assistant must write to that system.\n3. pilotChecklist: a 30-day pilot launch and sign-off checklist for the VP, with "- [ ]" checkboxes grouped under Before launch, Week 1, Week 2, Week 3, and Week 4 and sign-off. Use only weeks 1 to 4, and end with the VP decision and stop-early conditions.\nReply shape: {"sop":{"title":"...","markdown":"..."},"accessRequestEmail":{"title":"...","markdown":"..."},"pilotChecklist":{"title":"...","markdown":"..."}}`;
    const res = await callAssistModel({ system, prompt, schema: FixKitModelSchema, maxOutputTokens: 3500 });
    await settleAssist(client, reservation, true);
    return Response.json({
      artifacts: fixKitFromModel(res.data),
      usage: res.usage,
      estimatedCostUsd: costOf(res.usage, priceTableFromEnv()),
      latencyMs: res.latencyMs,
      modelId: res.modelId,
      quota: { used: q.used, limit: q.limit },
      source: "bedrock",
    });
  } catch (err) {
    await settleAssist(client, reservation, false);
    console.error(JSON.stringify({ level: "error", event: "fix_kit_failed", message: (err as Error).message }));
    return jsonError("The fix kit did not finish. Try again in a moment.", 502);
  }
}
