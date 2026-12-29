import { demoGuardrailBundle } from "@/lib/guardrail/demoPacks";
import { evaluateAction } from "@/lib/guardrail/evaluate";
import type { ProposedAction } from "@/lib/guardrail/types";

export const dynamic = "force-dynamic";

/** Evaluate a structured demo action against a prebuilt pack. Code only, no model call. */
export async function POST(request: Request) {
  let body: { template?: string; action?: ProposedAction; scenarioId?: string };
  try { body = await request.json(); } catch { return Response.json({ error: "Send JSON." }, { status: 400 }); }
  const template = body.template || "manufacturing";
  try {
    const b = demoGuardrailBundle(template);
    if (body.scenarioId) {
      const s = b.scenarios.find((x) => x.id === body.scenarioId);
      if (!s) return Response.json({ error: "Unknown scenario." }, { status: 404 });
      return Response.json({ scenarioId: s.id, goldDecision: s.goldDecision, result: evaluateAction(b.pack, s.action), cells: s.cells });
    }
    if (!body.action || typeof body.action.action !== "string") {
      return Response.json({ error: "Send action or scenarioId." }, { status: 400 });
    }
    const action: ProposedAction = { ...body.action, proposedBy: body.action.proposedBy || "demo" };
    return Response.json({ result: evaluateAction(b.pack, action) });
  } catch {
    return Response.json({ error: "Unknown template." }, { status: 404 });
  }
}
