import { bearer, jsonError, loadAssessment, UUID } from "@/lib/assist/server";
import { userClient } from "@/lib/server/backendStore";
import { loadPack } from "@/lib/guardrail/store";

export const dynamic = "force-dynamic";

/** Download the confirmed pack and generated tests as JSON. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return jsonError("Unknown assessment.", 404);
  const token = bearer(request);
  if (!token) return jsonError("Sign in to export the guardrail pack.", 401);
  const client = userClient(token);
  try {
    const a = await loadAssessment(client, id);
    if (!a) return jsonError("Assessment not found, or you are not a member of its workspace.", 404);
    const loaded = await loadPack(client, id);
    if (!loaded) return jsonError("No guardrail pack to export.", 404);
    const payload = {
      format: "resonanceforge-guardrail-pack-v1",
      assessmentId: id,
      workflowName: a.workflowName,
      version: loaded.pack.version,
      status: loaded.pack.status,
      sourceHash: loaded.pack.sourceHash,
      packHash: loaded.pack.packHash,
      rules: loaded.pack.rules.filter((r) => r.reviewStatus === "confirmed" || r.reviewStatus === "edited"),
      needsReview: loaded.pack.needsReview,
      stepMap: loaded.pack.stepMap,
      tests: loaded.pack.tests,
      note: "Sample or customer SOP content belongs to its owner. This export is the compiled pack only.",
    };
    return new Response(JSON.stringify(payload, null, 2), {
      headers: {
        "content-type": "application/json; charset=utf-8",
        "content-disposition": 'attachment; filename="guardrail-pack-v' + loaded.pack.version + '.json"',
      },
    });
  } catch (e) {
    return jsonError((e as Error).message, 500);
  }
}
