import { priceTableFromEnv } from "@/lib/agents/ledger";
import { backendStore, userClient } from "@/lib/server/backendStore";
import { dailyRunLimit, llmFromEnv } from "@/lib/server/llmFromEnv";
import { ndjsonStream } from "@/lib/server/ndjson";
import { runAssessment } from "@/lib/server/runAssessment";

export const dynamic = "force-dynamic";
// Amplify Gen 3 cuts server functions at 60 s. Four Nova Lite calls fit today; see PLAN M2 for step-per-request runs.
export const maxDuration = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return Response.json({ error: "Unknown assessment." }, { status: 404 });
  const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token) return Response.json({ error: "Sign in to run an assessment." }, { status: 401 });

  let llm;
  try { llm = llmFromEnv(); } catch { return Response.json({ error: "The model is not configured for this environment." }, { status: 503 }); }
  const store = backendStore(userClient(token));

  return ndjsonStream(async (send) => {
    const outcome = await runAssessment(id, { store, llm, prices: priceTableFromEnv(), dailyLimit: dailyRunLimit(), onEvent: (e) => send(e) });
    switch (outcome.kind) {
      case "ok": send({ type: "report", report: outcome.report }); break;
      case "not_found": send({ type: "error", message: "Assessment not found, or you are not a member of its workspace." }); break;
      case "busy": send({ type: "error", message: "This assessment is already running." }); break;
      case "quota": send({ type: "error", message: `This workspace has used its ${outcome.limit} runs for the last 24 hours.` }); break;
      case "invalid": send({ type: "error", message: `Answer all 15 questions first (${outcome.missing.length + outcome.invalid.length} left).` }); break;
      case "failed": send({ type: "error", message: outcome.message }); break;
    }
  });
}
