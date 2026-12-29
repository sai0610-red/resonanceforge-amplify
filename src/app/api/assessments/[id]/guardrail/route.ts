import { bearer, jsonError, loadAssessment, UUID } from "@/lib/assist/server";
import { userClient } from "@/lib/server/backendStore";
import { loadPack, runGeneratedTests } from "@/lib/guardrail/store";

export const dynamic = "force-dynamic";

/** Latest Guardrail Pack for an assessment, including rules, tests and last test results. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return jsonError("Unknown assessment.", 404);
  const token = bearer(request);
  if (!token) return jsonError("Sign in to view the guardrail pack.", 401);
  const client = userClient(token);
  try {
    const a = await loadAssessment(client, id);
    if (!a) return jsonError("Assessment not found, or you are not a member of its workspace.", 404);
    const loaded = await loadPack(client, id);
    if (!loaded) return Response.json({ pack: null });
    const testResults = loaded.pack.status === "confirmed" && loaded.pack.tests.length
      ? runGeneratedTests(loaded.pack)
      : [];
    return Response.json({
      packId: loaded.row.id,
      version: loaded.pack.version,
      status: loaded.pack.status,
      sourceHash: loaded.pack.sourceHash,
      packHash: loaded.pack.packHash,
      rules: loaded.pack.rules.map((r, i) => ({ ...r, id: loaded.ruleRows[i]?.id })),
      needsReview: loaded.pack.needsReview,
      stepMap: loaded.pack.stepMap,
      tests: loaded.pack.tests,
      testResults,
      createdAt: loaded.row.created_at,
    });
  } catch (e) {
    return jsonError((e as Error).message, 500);
  }
}
