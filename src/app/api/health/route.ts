export const dynamic = "force-dynamic";
export function GET() {
  return Response.json({ ok: true, backend: Boolean(process.env.AMPLIFY_BACKEND_URL), model: process.env.RF_LLM === "fake" ? "fake" : process.env.BEDROCK_MODEL_ID ?? process.env.AI_MODEL_ID ?? null });
}
