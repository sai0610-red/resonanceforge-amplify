import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { extractUpload, extractionLabel, MAX_UPLOAD_BYTES, sniffKind, TEXTRACT_USD_PER_PAGE, UploadError } from "../src/lib/documents/extract";
import { readPdf } from "../src/lib/documents/pdf";
import { handleExtract } from "../src/lib/documents/handleExtract";

const fx = (n: string) => new Uint8Array(readFileSync(join(__dirname, "fixtures", "docs", n)));
const ORG = "11111111-1111-4111-8111-111111111111";

function deps(over: Partial<Parameters<typeof extractUpload>[1]> = {}) {
  return {
    textract: vi.fn(async () => ({ text: "SOP-207 Returns desk checklist\nA supervisor approves refunds above 100 dollars.", pages: 1 })),
    pdf: readPdf,
    reserveQuota: vi.fn(async () => ({ allowed: true, used: 1, limit: 10 })),
    ...over,
  };
}

describe("file type detection", () => {
  it("detects PDF, PNG, JPEG and text by content", () => {
    expect(sniffKind(fx("text-single.pdf"), "a.pdf")).toBe("pdf");
    expect(sniffKind(fx("scan.png"), "a.png")).toBe("png");
    expect(sniffKind(fx("scan.jpg"), "a.jpg")).toBe("jpeg");
    expect(sniffKind(new TextEncoder().encode("hello sop"), "a.txt")).toBe("text");
    expect(sniffKind(new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]), "a.docx")).toBe(null);
  });
});

describe("extraction paths", () => {
  it("PNG scan goes to Amazon Textract and reports 1 page and the verified price", async () => {
    const d = deps();
    const r = await extractUpload({ name: "scan.png", bytes: fx("scan.png") }, d);
    expect(d.textract).toHaveBeenCalledTimes(1);
    expect(r.extractor).toBe("amazon-textract");
    expect(r.pages).toBe(1);
    expect(r.costUsd).toBe(TEXTRACT_USD_PER_PAGE);
    expect(r.label).toBe("Extracted with Amazon Textract (1 page, ~$0.0015)");
    expect(r.text).toContain("supervisor approves refunds");
  });

  it("JPEG scan goes to Amazon Textract", async () => {
    const r = await extractUpload({ name: "scan.jpg", bytes: fx("scan.jpg") }, deps());
    expect(r.extractor).toBe("amazon-textract");
  });

  it("single-page scanned PDF goes to Amazon Textract", async () => {
    const d = deps();
    const r = await extractUpload({ name: "scan-single.pdf", bytes: fx("scan-single.pdf") }, d);
    expect(d.textract).toHaveBeenCalledTimes(1);
    expect(r.extractor).toBe("amazon-textract");
  });

  it("single-page PDF falls back to embedded text if Textract rejects the document", async () => {
    const err = Object.assign(new Error("unsupported"), { name: "UnsupportedDocumentException" });
    const r = await extractUpload({ name: "text-single.pdf", bytes: fx("text-single.pdf") }, deps({ textract: vi.fn(async () => { throw err; }) }));
    expect(r.extractor).toBe("embedded-pdf-text");
    expect(r.text).toContain("manager approves invoices above 500 dollars");
    expect(r.note).toMatch(/embedded text/);
  });

  it("single-page PDF reports a permission problem instead of hiding it", async () => {
    const err = Object.assign(new Error("denied"), { name: "AccessDeniedException" });
    await expect(extractUpload({ name: "text-single.pdf", bytes: fx("text-single.pdf") }, deps({ textract: vi.fn(async () => { throw err; }) })))
      .rejects.toMatchObject({ status: 503 });
  });

  it("multi-page PDF with text uses embedded text, no Textract call, $0", async () => {
    const d = deps();
    const r = await extractUpload({ name: "text-multi.pdf", bytes: fx("text-multi.pdf") }, d);
    expect(d.textract).not.toHaveBeenCalled();
    expect(d.reserveQuota).not.toHaveBeenCalled();
    expect(r.extractor).toBe("embedded-pdf-text");
    expect(r.pages).toBe(2);
    expect(r.text).toContain("reviews the tracker every Friday");
    expect(r.label).toBe("Extracted embedded PDF text (2 pages, $0)");
  });

  it("multi-page scanned PDF is refused with a clear message, never sent to Textract", async () => {
    const d = deps();
    await expect(extractUpload({ name: "scan-multi.pdf", bytes: fx("scan-multi.pdf") }, d)).rejects.toMatchObject({ status: 422, message: expect.stringContaining("multi-page scan") });
    expect(d.textract).not.toHaveBeenCalled();
  });

  it("plain text is read directly", async () => {
    const r = await extractUpload({ name: "sop.md", bytes: new TextEncoder().encode("# SOP\nStep one.") }, deps());
    expect(r.extractor).toBe("plain-text");
    expect(r.label).toBe("Plain text upload ($0)");
  });

  it("rejects files over 4 MB, empty files and unsupported types", async () => {
    await expect(extractUpload({ name: "big.png", bytes: new Uint8Array(MAX_UPLOAD_BYTES + 1) }, deps())).rejects.toMatchObject({ status: 413 });
    await expect(extractUpload({ name: "empty.txt", bytes: new Uint8Array() }, deps())).rejects.toMatchObject({ status: 400 });
    await expect(extractUpload({ name: "a.docx", bytes: new Uint8Array([0x50, 0x4b, 3, 4, 0, 0]) }, deps())).rejects.toMatchObject({ status: 415 });
  });

  it("reports when Textract finds no text in an image", async () => {
    await expect(extractUpload({ name: "blank.png", bytes: fx("scan.png") }, deps({ textract: vi.fn(async () => ({ text: "", pages: 1 })) }))).rejects.toMatchObject({ status: 422 });
  });

  it("labels partial page reads honestly", () => {
    expect(extractionLabel({ extractor: "amazon-textract", pages: 3, pagesProcessed: 1, costUsd: 0.0015 })).toBe("Extracted with Amazon Textract (page 1 of 3 pages, ~$0.0015)");
  });
});

describe("quota guard", () => {
  it("stops before calling Textract when the daily quota is used up", async () => {
    const d = deps({ reserveQuota: vi.fn(async () => ({ allowed: false, used: 10, limit: 10 })) });
    await expect(extractUpload({ name: "scan.png", bytes: fx("scan.png") }, d)).rejects.toMatchObject({ status: 429, message: expect.stringContaining("10 of its 10") });
    expect(d.textract).not.toHaveBeenCalled();
  });
  it("releases the reservation when Textract is not permitted (503), so quota is not used", async () => {
    const err = Object.assign(new Error("denied"), { name: "AccessDeniedException" });
    const settleQuota = vi.fn(async () => {});
    const d = deps({ textract: vi.fn(async () => { throw err; }), reserveQuota: vi.fn(async () => ({ allowed: true, used: 1, limit: 5, reservation: "r1" })), settleQuota });
    await expect(extractUpload({ name: "scan.png", bytes: fx("scan.png") }, d)).rejects.toMatchObject({ status: 503 });
    expect(settleQuota).toHaveBeenCalledWith("r1", false);
  });
  it("releases the reservation when Textract fails on a single-page PDF", async () => {
    const err = Object.assign(new Error("throttled"), { name: "ThrottlingException" });
    const settleQuota = vi.fn(async () => {});
    const d = deps({ textract: vi.fn(async () => { throw err; }), reserveQuota: vi.fn(async () => ({ allowed: true, used: 1, limit: 5, reservation: "r2" })), settleQuota });
    await expect(extractUpload({ name: "scan-single.pdf", bytes: fx("scan-single.pdf") }, d)).rejects.toMatchObject({ status: 502 });
    expect(settleQuota).toHaveBeenCalledWith("r2", false);
  });
  it("releases the reservation when Textract rejects a single-page PDF and embedded text is used", async () => {
    const err = Object.assign(new Error("unsupported"), { name: "UnsupportedDocumentException" });
    const settleQuota = vi.fn(async () => {});
    const d = deps({ textract: vi.fn(async () => { throw err; }), reserveQuota: vi.fn(async () => ({ allowed: true, used: 1, limit: 5, reservation: "r3" })), settleQuota });
    const r = await extractUpload({ name: "text-single.pdf", bytes: fx("text-single.pdf") }, d);
    expect(r.extractor).toBe("embedded-pdf-text");
    expect(settleQuota).toHaveBeenCalledWith("r3", false);
  });
  it("keeps the reservation counted when Textract succeeds", async () => {
    const settleQuota = vi.fn(async () => {});
    const d = deps({ reserveQuota: vi.fn(async () => ({ allowed: true, used: 1, limit: 5, reservation: "r4" })), settleQuota });
    await extractUpload({ name: "scan.png", bytes: fx("scan.png") }, d);
    expect(settleQuota).toHaveBeenCalledWith("r4", true);
  });
  it("explains the app-wide monthly cap and still reads multi-page digital PDFs for $0", async () => {
    const d = deps({ reserveQuota: vi.fn(async () => ({ allowed: false, used: 25, limit: 25, scope: "global" as const })) });
    await expect(extractUpload({ name: "scan.png", bytes: fx("scan.png") }, d)).rejects.toMatchObject({ status: 429, message: expect.stringContaining("25 Amazon Textract pages for this month") });
    expect(d.textract).not.toHaveBeenCalled();
    const r = await extractUpload({ name: "text-multi.pdf", bytes: fx("text-multi.pdf") }, d);
    expect(r.extractor).toBe("embedded-pdf-text");
    expect(r.costUsd).toBe(0);
  });
  it("reserves one page per Textract call", async () => {
    const d = deps();
    await extractUpload({ name: "scan.jpg", bytes: fx("scan.jpg") }, d);
    expect(d.reserveQuota).toHaveBeenCalledWith(1);
  });
});

function req(opts: { token?: string; org?: string; file?: Uint8Array; name?: string; raw?: boolean }) {
  const headers: Record<string, string> = {};
  if (opts.token) headers.authorization = `Bearer ${opts.token}`;
  if (opts.raw) return new Request("http://x/api/documents/extract", { method: "POST", headers, body: "not a form" });
  const form = new FormData();
  if (opts.org !== undefined) form.set("org", opts.org);
  if (opts.file) form.set("file", new File([opts.file as BlobPart], opts.name ?? "scan.png"));
  return new Request("http://x/api/documents/extract", { method: "POST", headers, body: form });
}

function routeDeps(over: Record<string, unknown> = {}) {
  return {
    isMember: vi.fn(async () => true),
    reserveQuota: vi.fn(async () => ({ allowed: true, used: 1, limit: 10 })),
    textract: vi.fn(async () => ({ text: "Checklist text from Textract", pages: 1 })),
    pdf: readPdf,
    ...over,
  };
}

describe("upload route", () => {
  it("requires sign-in", async () => {
    const res = await handleExtract(req({ org: ORG, file: fx("scan.png") }), routeDeps());
    expect(res.status).toBe(401);
  });
  it("rejects a bad workspace id", async () => {
    const res = await handleExtract(req({ token: "t", org: "nope", file: fx("scan.png") }), routeDeps());
    expect(res.status).toBe(400);
  });
  it("refuses a workspace the user is not a member of", async () => {
    const d = routeDeps({ isMember: vi.fn(async () => false) });
    const res = await handleExtract(req({ token: "t", org: ORG, file: fx("scan.png") }), d);
    expect(res.status).toBe(404);
    expect(d.textract).not.toHaveBeenCalled();
  });
  it("returns extracted text and the honest label", async () => {
    const res = await handleExtract(req({ token: "t", org: ORG, file: fx("scan.png") }), routeDeps());
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.extractor).toBe("amazon-textract");
    expect(body.label).toBe("Extracted with Amazon Textract (1 page, ~$0.0015)");
    expect(body.quota).toMatchObject({ used: 1, limit: 10 });
  });
  it("answers JSON on quota exhaustion", async () => {
    const res = await handleExtract(req({ token: "t", org: ORG, file: fx("scan.png") }), routeDeps({ reserveQuota: vi.fn(async () => ({ allowed: false, used: 10, limit: 10 })) }));
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/Textract pages/);
  });
  it("answers JSON when Textract is not permitted", async () => {
    const err = Object.assign(new Error("denied"), { name: "AccessDeniedException" });
    const res = await handleExtract(req({ token: "t", org: ORG, file: fx("scan.png") }), routeDeps({ textract: vi.fn(async () => { throw err; }) }));
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/not available/);
  });
  it("answers JSON when the quota check itself fails", async () => {
    const res = await handleExtract(req({ token: "t", org: ORG, file: fx("scan.png") }), routeDeps({ reserveQuota: vi.fn(async () => { throw new Error("db down"); }) }));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBeTruthy();
  });
  it("rejects a body that is not form data", async () => {
    const res = await handleExtract(req({ token: "t", raw: true }), routeDeps());
    expect(res.status).toBe(400);
  });
  it("rejects a missing file", async () => {
    const res = await handleExtract(req({ token: "t", org: ORG }), routeDeps());
    expect(res.status).toBe(400);
  });
  it("uses UploadError for user-facing failures", () => {
    expect(new UploadError("x", 400).status).toBe(400);
  });
});
