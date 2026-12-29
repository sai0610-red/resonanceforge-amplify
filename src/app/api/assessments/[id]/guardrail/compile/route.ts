import { bearer, jsonError, loadAssessment, UUID } from "@/lib/assist/server";
import { userClient } from "@/lib/server/backendStore";
import { compileGuardrailPack, loadSopDocs, persistDraft } from "@/lib/guardrail/store";

export const dynamic = "force-dynamic";

/** Compile a draft Guardrail Pack from the assessment's stored SOP chunks. Pure code, no model call. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return jsonError("Unknown assessment.", 404);
  const token = bearer(request);
  if (!token) return jsonError("Sign in to compile a guardrail pack.", 401);
  const client = userClient(token);
  try {
    const a = await loadAssessment(client, id);
    if (!a) return jsonError("Assessment not found, or you are not a member of its workspace.", 404);
    const docs = await loadSopDocs(client, id);
    if (docs.length === 0) return jsonError("Upload at least one procedure document before compiling a guardrail pack.", 400);
    const pack = compileGuardrailPack(docs);
    const { packId, version } = await persistDraft(client, a.orgId, id, pack);
    return Response.json({
      packId,
      version,
      status: pack.status,
      sourceHash: pack.sourceHash,
      packHash: pack.packHash,
      rules: pack.rules,
      needsReview: pack.needsReview,
      stepMap: pack.stepMap,
      documentCount: docs.length,
    });
  } catch (e) {
    return jsonError((e as Error).message, 500);
  }
}
