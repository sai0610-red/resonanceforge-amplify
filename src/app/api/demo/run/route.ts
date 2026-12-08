import { runPipeline } from "@/lib/agents/pipeline";
import { NOVA_LITE_PRICES } from "@/lib/agents/ledger";
import { createDemoLlm } from "@/lib/demo/demoLlm";
import { DEMO_ANSWERS, DEMO_CONTEXT, DEMO_DOCUMENTS } from "@/lib/demo/redRiver";
import { chunkDocument } from "@/lib/evidence/chunk";
import { MemoryRetriever } from "@/lib/evidence/memoryRetriever";
import { ndjsonStream } from "@/lib/server/ndjson";

export const dynamic = "force-dynamic";

/** The public, sign-up-free demo: the real pipeline, scripted model replies, fictional documents. Costs nothing to run. */
export function POST() {
  return ndjsonStream(async (send) => {
    const chunks = DEMO_DOCUMENTS.flatMap((d) => chunkDocument(d.name, d.text).map((c) => ({ ...c, id: `${d.name}#${c.ordinal}` })));
    const report = await runPipeline({
      context: DEMO_CONTEXT, answers: DEMO_ANSWERS, retriever: new MemoryRetriever(chunks), llm: createDemoLlm(), prices: NOVA_LITE_PRICES,
      onEvent: (e) => send(e),
    });
    send({ type: "report", report, answers: DEMO_ANSWERS });
  });
}
