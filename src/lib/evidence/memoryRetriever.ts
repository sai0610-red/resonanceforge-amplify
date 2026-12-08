import type { EvidenceChunk } from "./chunk";
import type { EvidenceRetriever } from "../agents/pipeline";

const STOP = new Set("the a an and or of to in for on with is are be by at as it this that from we our".split(" "));
/** Light stemming (plural and -ing/-ed endings), close enough to Postgres english FTS for tests and the demo. */
const stem = (t: string) => t.replace(/(?:ing|ed)$/, "").replace(/(?<=[a-z]{3}[^s])s$/, "");
export const tokenize = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2 && !STOP.has(t)).map(stem);

/**
 * In-memory BM25 over chunks. Used by tests and the offline demo; deployed apps rank in Postgres
 * with full-text search (see migrations/*_evidence.sql, public.search_evidence).
 */
export class MemoryRetriever implements EvidenceRetriever {
  private readonly docs: { chunk: EvidenceChunk; tf: Map<string, number>; len: number }[];
  private readonly df = new Map<string, number>();
  private readonly avgLen: number;
  constructor(chunks: readonly EvidenceChunk[]) {
    this.docs = chunks.map((chunk) => {
      const toks = tokenize(chunk.text);
      const tf = new Map<string, number>();
      for (const t of toks) tf.set(t, (tf.get(t) ?? 0) + 1);
      for (const t of tf.keys()) this.df.set(t, (this.df.get(t) ?? 0) + 1);
      return { chunk, tf, len: toks.length };
    });
    this.avgLen = this.docs.reduce((a, d) => a + d.len, 0) / Math.max(1, this.docs.length);
  }
  async search(query: string, k: number): Promise<EvidenceChunk[]> {
    const q = [...new Set(tokenize(query))];
    const N = this.docs.length;
    const scored = this.docs.map((d) => {
      let s = 0;
      for (const t of q) {
        const f = d.tf.get(t);
        if (!f) continue;
        const idf = Math.log(1 + (N - (this.df.get(t) ?? 0) + 0.5) / ((this.df.get(t) ?? 0) + 0.5));
        s += (idf * f * 2.2) / (f + 1.2 * (0.25 + 0.75 * (d.len / (this.avgLen || 1))));
      }
      return { d, s };
    });
    return scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s || a.d.chunk.id.localeCompare(b.d.chunk.id)).slice(0, k).map((x) => x.d.chunk);
  }
}
