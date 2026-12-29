import { bearer, jsonError, loadAssessment, UUID } from "@/lib/assist/server";
import { userClient } from "@/lib/server/backendStore";
import { loadPack, packHashOf, persistTests, runGeneratedTests, withGeneratedTests } from "@/lib/guardrail/store";
import type { CompiledRule } from "@/lib/guardrail/types";

export const dynamic = "force-dynamic";

/** Freeze confirmed rules, compute pack_hash, generate and run regression tests. No model call. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return jsonError("Unknown assessment.", 404);
  const token = bearer(request);
  if (!token) return jsonError("Sign in to confirm a guardrail pack.", 401);
  const client = userClient(token);
  try {
    const a = await loadAssessment(client, id);
    if (!a) return jsonError("Assessment not found, or you are not a member of its workspace.", 404);
    const loaded = await loadPack(client, id);
    if (!loaded) return jsonError("Compile a pack before confirming it.", 400);
    if (loaded.pack.status === "superseded") return jsonError("This pack was superseded. Compile again.", 409);

    // Refresh review statuses from DB (already in loaded.pack.rules)
    const rules = loaded.pack.rules as CompiledRule[];
    const confirmed = rules.filter((r) => r.reviewStatus === "confirmed" || r.reviewStatus === "edited");
    if (confirmed.length === 0) return jsonError("Confirm at least one rule before freezing the pack.", 400);

    const hash = packHashOf(rules);
    const pack = withGeneratedTests({ ...loaded.pack, status: "confirmed", packHash: hash });
    const upd = await client.from("guardrail_packs").update({ status: "confirmed", pack_hash: hash }).eq("id", loaded.row.id).select("id").single();
    if (upd.error) throw new Error(upd.error.message);
    await persistTests(client, a.orgId, loaded.row.id, pack);
    const testResults = runGeneratedTests(pack);
    return Response.json({
      packId: loaded.row.id,
      version: pack.version,
      status: pack.status,
      packHash: pack.packHash,
      confirmedRules: confirmed.length,
      tests: pack.tests,
      testResults,
    });
  } catch (e) {
    return jsonError((e as Error).message, 500);
  }
}
