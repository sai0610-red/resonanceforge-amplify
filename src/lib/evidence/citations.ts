import type { EvidenceChunk } from "./chunk";

/** Label chunks E1..En for a prompt. The label map is the only set of citations an agent may use. */
export function labelEvidence(chunks: readonly EvidenceChunk[]): { block: string; labels: Map<string, EvidenceChunk> } {
  const labels = new Map<string, EvidenceChunk>();
  const lines = chunks.map((c, i) => {
    const label = `E${i + 1}`;
    labels.set(label, c);
    return `[${label}] (${c.documentName}, part ${c.ordinal + 1})\n${c.text}`;
  });
  return { block: lines.length ? lines.join("\n\n") : "(no customer documents were provided)", labels };
}

/** Keep only citations the agent was actually shown. Returns the kept list and how many were dropped. */
export function validateCitations(cited: readonly string[] | undefined, labels: ReadonlyMap<string, EvidenceChunk>): { kept: string[]; dropped: string[] } {
  const kept: string[] = [];
  const dropped: string[] = [];
  for (const raw of cited ?? []) {
    const c = raw.replace(/[[\]\s]/g, "").toUpperCase();
    (labels.has(c) ? kept : dropped).push(c);
  }
  return { kept: [...new Set(kept)], dropped };
}

/** Strip inline [E7]-style markers that point at evidence the agent was not shown. */
export function scrubInlineCitations(text: string, labels: ReadonlyMap<string, EvidenceChunk>): { text: string; dropped: number } {
  let dropped = 0;
  const out = text.replace(/\[(E\d+)\]/gi, (m, l: string) => (labels.has(l.toUpperCase()) ? m : (dropped++, "")));
  return { text: out.replace(/ {2,}/g, " "), dropped };
}
