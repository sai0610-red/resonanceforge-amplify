/**
 * Turns an uploaded SOP (plain text, PDF, PNG or JPEG) into text, and says honestly how.
 *
 * - PNG, JPEG and single-page PDFs go to Amazon Textract DetectDocumentText (sync; it reads
 *   images and single-page PDFs only).
 * - Multi-page PDFs: the embedded text layer is read locally with unpdf (pdf.js, no native
 *   binary), at no Textract cost. A multi-page scan with no text layer is refused with a clear
 *   message asking for page images or single-page PDFs, because sync Textract rejects multi-page PDFs.
 * Pure logic with injected dependencies, so it is unit-tested without AWS or a database.
 */

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const TEXTRACT_DAILY_PAGE_LIMIT = 10;
/** us-east-1 synchronous DetectDocumentText, first 1M pages/month: $1.50 per 1,000 pages (AWS Price List API). */
export const TEXTRACT_USD_PER_PAGE = 0.0015;
export const MAX_TEXT_CHARS = 60_000;

export type UploadKind = "text" | "pdf" | "png" | "jpeg";
export type Extractor = "plain-text" | "amazon-textract" | "embedded-pdf-text";

export interface ExtractionResult {
  name: string;
  text: string;
  extractor: Extractor;
  pages: number;
  pagesProcessed: number;
  costUsd: number;
  /** Short, user-facing sentence, e.g. "Extracted with Amazon Textract (1 page, ~$0.0015)". */
  label: string;
  note?: string;
  quota?: { used: number; limit: number };
}

export class UploadError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export interface ExtractDeps {
  textract: (bytes: Uint8Array) => Promise<{ text: string; pages: number }>;
  pdf: (bytes: Uint8Array) => Promise<{ pages: number; pageTexts: string[] }>;
  reserveQuota: (pages: number) => Promise<{ allowed: boolean; used: number; limit: number }>;
}

export function sniffKind(bytes: Uint8Array, fileName: string): UploadKind | null {
  const b = bytes;
  if (b.length >= 4 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return "pdf"; // %PDF
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (/\.(txt|md|markdown)$/i.test(fileName) || !/\.[a-z0-9]+$/i.test(fileName)) {
    // Plain text: reject if it looks binary (contains a NUL byte).
    const sample = b.subarray(0, 4096);
    if (sample.includes(0)) return null;
    return "text";
  }
  return null;
}

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;
const usd = (n: number) => `$${n.toFixed(4)}`;

export function extractionLabel(r: Pick<ExtractionResult, "extractor" | "pages" | "pagesProcessed" | "costUsd">): string {
  switch (r.extractor) {
    case "amazon-textract":
      return r.pagesProcessed < r.pages
        ? `Extracted with Amazon Textract (page 1 of ${r.pages} pages, ~${usd(r.costUsd)})`
        : `Extracted with Amazon Textract (${plural(r.pagesProcessed, "page")}, ~${usd(r.costUsd)})`;
    case "embedded-pdf-text":
      return `Extracted embedded PDF text (${plural(r.pages, "page")}, $0)`;
    default:
      return "Plain text upload ($0)";
  }
}

function clean(text: string): string {
  return text.split(String.fromCharCode(0)).join("").replace(/[ \t]+\n/g, "\n").trim();
}

async function reserve(deps: ExtractDeps, pages: number) {
  const q = await deps.reserveQuota(pages);
  if (!q.allowed) {
    throw new UploadError(`This workspace has used ${q.used} of its ${q.limit} Amazon Textract pages for the last 24 hours. Try again later, or upload a text file or a PDF with selectable text.`, 429);
  }
  return q;
}

async function textractOrThrow(deps: ExtractDeps, bytes: Uint8Array) {
  try {
    return await deps.textract(bytes);
  } catch (err) {
    const name = (err as { name?: string })?.name ?? "";
    if (name === "UnsupportedDocumentException" || name === "BadDocumentException") {
      throw new UploadError("Amazon Textract could not read this file. Try a clearer PNG or JPEG scan, or a PDF with selectable text.", 422);
    }
    if (name === "DocumentTooLargeException") throw new UploadError("This file is too large for Amazon Textract. Use a file under 4 MB.", 413);
    if (name === "AccessDeniedException") throw new UploadError("Amazon Textract is not available in this environment right now. Upload a text file or a PDF with selectable text.", 503);
    throw new UploadError("Amazon Textract did not answer. Try again in a moment, or upload a text file.", 502);
  }
}

export async function extractUpload(input: { name: string; bytes: Uint8Array }, deps: ExtractDeps): Promise<ExtractionResult> {
  const { bytes } = input;
  const name = input.name.replace(/[\r\n]/g, " ").slice(0, 160) || "Uploaded document";
  if (bytes.length === 0) throw new UploadError(`"${name}" is empty.`, 400);
  if (bytes.length > MAX_UPLOAD_BYTES) throw new UploadError(`"${name}" is larger than 4 MB. Split it or upload a smaller file.`, 413);
  const kind = sniffKind(bytes, name);
  if (!kind) throw new UploadError(`"${name}" is not a supported file. Upload .txt, .md, .pdf, .png, .jpg or .jpeg.`, 415);

  const finish = (r: Omit<ExtractionResult, "label" | "name">): ExtractionResult => {
    const text = clean(r.text);
    if (!text) throw new UploadError(`No text was found in "${name}".`, 422);
    if (text.length > MAX_TEXT_CHARS) throw new UploadError(`"${name}" has more than ${MAX_TEXT_CHARS.toLocaleString("en-US")} characters of text. Split it or trim it.`, 413);
    const out = { name, ...r, text };
    return { ...out, label: extractionLabel(out) };
  };

  if (kind === "text") {
    return finish({ text: new TextDecoder("utf-8", { fatal: false }).decode(bytes), extractor: "plain-text", pages: 1, pagesProcessed: 0, costUsd: 0 });
  }

  if (kind === "png" || kind === "jpeg") {
    const quota = await reserve(deps, 1);
    const t = await textractOrThrow(deps, bytes);
    return finish({ text: t.text, extractor: "amazon-textract", pages: 1, pagesProcessed: 1, costUsd: TEXTRACT_USD_PER_PAGE, quota });
  }

  // PDF
  let info: Awaited<ReturnType<ExtractDeps["pdf"]>>;
  try { info = await deps.pdf(bytes); } catch {
    throw new UploadError(`"${name}" could not be opened as a PDF. It may be damaged or password-protected.`, 422);
  }
  const pages = Math.max(1, info.pages);

  if (pages === 1) {
    const quota = await reserve(deps, 1);
    try {
      const t = await deps.textract(bytes);
      if (clean(t.text)) return finish({ text: t.text, extractor: "amazon-textract", pages: 1, pagesProcessed: 1, costUsd: TEXTRACT_USD_PER_PAGE, quota });
    } catch (err) {
      const n = (err as { name?: string })?.name ?? "";
      // Fall through to embedded text only for document problems; permission or service errors are reported.
      if (n !== "UnsupportedDocumentException" && n !== "BadDocumentException") await textractOrThrow(deps, bytes);
    }
    const embedded = info.pageTexts.join("\n\n");
    if (clean(embedded)) {
      return finish({ text: embedded, extractor: "embedded-pdf-text", pages: 1, pagesProcessed: 0, costUsd: 0, quota,
        note: "Amazon Textract returned no text for this page, so the PDF's embedded text was used instead." });
    }
    throw new UploadError(`No text was found in "${name}".`, 422);
  }

  const embedded = info.pageTexts.join("\n\n");
  if (clean(embedded).length >= 20) {
    return finish({ text: embedded, extractor: "embedded-pdf-text", pages, pagesProcessed: 0, costUsd: 0 });
  }

  // Multi-page scan with no text layer: synchronous Textract reads single-page PDFs only.
  throw new UploadError(`"${name}" has ${pages} pages and no selectable text (it looks like a multi-page scan). Amazon Textract reads scans one page at a time here, so save each page as a PNG or JPEG, or as a single-page PDF, and upload those.`, 422);
}
