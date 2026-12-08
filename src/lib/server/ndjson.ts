/** Stream newline-delimited JSON events to the browser while a run progresses. */
export function ndjsonStream(work: (send: (event: unknown) => void) => Promise<void>): Response {
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (e: unknown) => controller.enqueue(enc.encode(JSON.stringify(e) + "\n"));
      try { await work(send); } catch { send({ type: "error", message: "The run failed unexpectedly." }); } finally { controller.close(); }
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
