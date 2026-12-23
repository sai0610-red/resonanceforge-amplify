import { extractText, getDocumentProxy } from "unpdf";

/** Reads the page count and the embedded text layer of each page (pdf.js via unpdf; no native binary). */
export async function readPdf(bytes: Uint8Array): Promise<{ pages: number; pageTexts: string[] }> {
  // Copy: pdf.js may transfer/detach the buffer it is given.
  const pdf = await getDocumentProxy(new Uint8Array(bytes));
  const { totalPages, text } = await extractText(pdf, { mergePages: false });
  const pageTexts = (Array.isArray(text) ? text : [text]).map((t) => String(t ?? ""));
  return { pages: totalPages, pageTexts };
}
