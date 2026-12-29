import { demoGuardrailBundle, DEMO_GUARDRAIL_BUNDLES } from "@/lib/guardrail/demoPacks";

export const dynamic = "force-dynamic";

/** Prebuilt Guardrail Pack for a demo template. Computed by the same code path; no model call. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const template = url.searchParams.get("template") || "manufacturing";
  try {
    const b = demoGuardrailBundle(template);
    return Response.json({
      templateId: b.templateId,
      company: b.company,
      industry: b.industry,
      heldOut: Boolean(b.heldOut),
      documents: b.documents,
      pack: {
        version: b.pack.version,
        status: b.pack.status,
        sourceHash: b.pack.sourceHash,
        packHash: b.pack.packHash,
        rules: b.pack.rules,
        needsReview: b.pack.needsReview,
        stepMap: b.pack.stepMap,
        tests: b.pack.tests,
      },
      testResults: b.testResults,
      scenarios: b.scenarios,
      templates: DEMO_GUARDRAIL_BUNDLES.map((x) => ({ id: x.templateId, company: x.company, industry: x.industry, heldOut: Boolean(x.heldOut) })),
      note: "Sample businesses are fictional. Plain Nova Lite answers are recorded scripted examples that show how the pack catches mistakes. This endpoint makes no model call.",
    });
  } catch {
    return Response.json({ error: "Unknown template." }, { status: 404 });
  }
}
