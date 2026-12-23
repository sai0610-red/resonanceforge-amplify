import { runPipeline } from "@/lib/agents/pipeline";
import { NOVA_LITE_PRICES } from "@/lib/agents/ledger";
import { createDemoLlm } from "@/lib/demo/demoLlm";
import { demoTemplate } from "@/lib/demo/templates";
import { chunkDocument } from "@/lib/evidence/chunk";
import { MemoryRetriever } from "@/lib/evidence/memoryRetriever";
import { ndjsonStream } from "@/lib/server/ndjson";

export const dynamic = "force-dynamic";

/** The public, sign-up-free demo: the real pipeline, scripted model replies, fictional documents. Costs nothing to run. */
export function POST(request: Request) {
  const template = demoTemplate(new URL(request.url).searchParams.get("template"));
  return ndjsonStream(async (send) => {
    const chunks = template.documents.flatMap((d) => chunkDocument(d.name, d.text).map((c) => ({ ...c, id: `${d.name}#${c.ordinal}` })));
    const report = await runPipeline({
      context: template.context, answers: template.answers, retriever: new MemoryRetriever(chunks), llm: createDemoLlm(template), prices: NOVA_LITE_PRICES,
      onEvent: (e) => send(e),
    });
    send({ type: "report", report, answers: template.answers, template: template.id });
  });
}
