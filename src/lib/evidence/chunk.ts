export interface EvidenceChunk { id: string; documentName: string; ordinal: number; text: string }

/**
 * Split a document into paragraph-aligned chunks of roughly maxChars characters.
 * Deterministic, so the same upload always yields the same chunk ids.
 */
export function chunkDocument(documentName: string, text: string, maxChars = 900): Omit<EvidenceChunk, "id">[] {
  const paragraphs = text.replace(/\r\n/g, "\n").split(/\n\s*\n/).map((p) => p.replace(/\s+/g, " ").trim()).filter(Boolean);
  const chunks: Omit<EvidenceChunk, "id">[] = [];
  let buf = "";
  const flush = () => { if (buf) { chunks.push({ documentName, ordinal: chunks.length, text: buf }); buf = ""; } };
  for (const p of paragraphs) {
    if (p.length > maxChars) {
      flush();
      for (let i = 0; i < p.length; i += maxChars) chunks.push({ documentName, ordinal: chunks.length, text: p.slice(i, i + maxChars) });
      continue;
    }
    if (buf && buf.length + 1 + p.length > maxChars) flush();
    buf = buf ? `${buf}\n${p}` : p;
  }
  flush();
  return chunks;
}

export const MAX_DOCUMENT_CHARS = 60_000;
export const MAX_DOCUMENTS_PER_ASSESSMENT = 5;
