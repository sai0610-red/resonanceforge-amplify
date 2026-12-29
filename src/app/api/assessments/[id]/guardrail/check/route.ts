import { bearer, jsonError, loadAssessment, UUID } from "@/lib/assist/server";
import { userClient } from "@/lib/server/backendStore";
import { evaluateAction, loadPack } from "@/lib/guardrail/store";
import type { ProposedAction } from "@/lib/guardrail/types";

export const dynamic = "force-dynamic";

/** Evaluate a proposed action against the confirmed Guardrail Pack. Decision is code-only. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return jsonError("Unknown assessment.", 404);
  const token = bearer(request);
  if (!token) return jsonError("Sign in to check an action against the guardrail pack.", 401);
  let body: { action?: ProposedAction; proposedDecision?: string; proposedBy?: string };
  try { body = await request.json(); } catch { return jsonError("Send JSON.", 400); }
  if (!body.action || typeof body.action.action !== "string") return jsonError("Send an action object with an action string.", 400);

  const client = userClient(token);
  try {
    const a = await loadAssessment(client, id);
    if (!a) return jsonError("Assessment not found, or you are not a member of its workspace.", 404);
    const loaded = await loadPack(client, id);
    if (!loaded || loaded.pack.status !== "confirmed") return jsonError("Confirm a guardrail pack before checking actions.", 400);

    const action: ProposedAction = {
      ...body.action,
      proposedBy: (body.proposedBy as ProposedAction["proposedBy"]) || body.action.proposedBy || "pasted",
    };
    const result = evaluateAction(loaded.pack, action);
    await client.from("guardrail_checks").insert({
      org_id: a.orgId,
      pack_id: loaded.row.id,
      proposed_by: action.proposedBy,
      action,
      proposed_decision: body.proposedDecision ?? null,
      final_decision: result.decision,
      fired: result.firedRules,
    });
    return Response.json(result);
  } catch (e) {
    return jsonError((e as Error).message, 500);
  }
}
