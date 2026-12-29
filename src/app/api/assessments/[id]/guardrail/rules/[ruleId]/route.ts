import { bearer, jsonError, loadAssessment, UUID } from "@/lib/assist/server";
import { userClient } from "@/lib/server/backendStore";

export const dynamic = "force-dynamic";

/** Confirm, edit or reject a single compiled rule. Unconfirmed rules are not enforced. */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string; ruleId: string }> }) {
  const { id, ruleId } = await params;
  if (!UUID.test(id) || !UUID.test(ruleId)) return jsonError("Unknown assessment or rule.", 404);
  const token = bearer(request);
  if (!token) return jsonError("Sign in to review guardrail rules.", 401);
  let body: { reviewStatus?: string; params?: unknown; effect?: string };
  try { body = await request.json(); } catch { return jsonError("Send JSON.", 400); }
  const status = String(body.reviewStatus ?? "");
  if (!["confirmed", "edited", "rejected", "proposed"].includes(status)) {
    return jsonError("reviewStatus must be confirmed, edited, rejected or proposed.", 400);
  }
  const client = userClient(token);
  try {
    const a = await loadAssessment(client, id);
    if (!a) return jsonError("Assessment not found, or you are not a member of its workspace.", 404);
    const update: Record<string, unknown> = { review_status: status };
    if (status === "edited") {
      if (body.params) update.params = body.params;
      if (body.effect) update.effect = body.effect;
    }
    const res = await client.from("guardrail_rules").update(update).eq("id", ruleId).eq("org_id", a.orgId).select("id, rule_key, review_status, params, effect").maybeSingle();
    if (res.error) throw new Error(res.error.message);
    if (!res.data) return jsonError("Rule not found.", 404);
    return Response.json({ rule: res.data });
  } catch (e) {
    return jsonError((e as Error).message, 500);
  }
}
