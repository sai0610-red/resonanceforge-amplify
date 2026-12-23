import { chunkDocument, MAX_DOCUMENT_CHARS, MAX_DOCUMENTS_PER_ASSESSMENT } from "./chunk";

export interface PendingDoc {
  name: string;
  text: string;
  /** How the text was extracted; stored on evidence_documents. */
  extractor?: "plain-text" | "amazon-textract" | "embedded-pdf-text";
  pages?: number;
  costUsd?: number;
  label?: string;
  note?: string;
}

export function checkDocuments(docs: PendingDoc[]): string | null {
  if (docs.length > MAX_DOCUMENTS_PER_ASSESSMENT) return `Add at most ${MAX_DOCUMENTS_PER_ASSESSMENT} documents.`;
  for (const d of docs) {
    if (!d.text.trim()) return `"${d.name}" is empty.`;
    if (d.text.length > MAX_DOCUMENT_CHARS) return `"${d.name}" is longer than ${MAX_DOCUMENT_CHARS.toLocaleString()} characters. Split it or trim it.`;
    if (d.text.includes("\u0000")) return `"${d.name}" looks like a binary file. Use plain text or Markdown.`;
  }
  return null;
}

/** Rows for evidence_chunks, built in the browser so no server code touches the upload. */
export function chunkRows(doc: PendingDoc, ids: { documentId: string; assessmentId: string; orgId: string }) {
  return chunkDocument(doc.name, doc.text).map((c) => ({ document_id: ids.documentId, assessment_id: ids.assessmentId, org_id: ids.orgId, document_name: doc.name.slice(0, 160), ordinal: c.ordinal, text: c.text }));
}
