import { extractUpload, MAX_UPLOAD_BYTES, TEXTRACT_DAILY_PAGE_LIMIT, UploadError, type ExtractDeps, type QuotaResult } from "./extract";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ExtractRouteDeps {
  /** True if the signed-in user (from the bearer token) is a member of the workspace. RLS decides. */
  isMember: (token: string, orgId: string) => Promise<boolean>;
  reserveQuota: (token: string, orgId: string, pages: number) => Promise<QuotaResult>;
  settleQuota?: (token: string, reservation: string, succeeded: boolean) => Promise<void>;
  textract: ExtractDeps["textract"];
  pdf: ExtractDeps["pdf"];
}

/** POST multipart/form-data: file, org. Authorization: Bearer <user JWT>. Always answers JSON, never throws. */
export async function handleExtract(request: Request, deps: ExtractRouteDeps): Promise<Response> {
  const json = (body: unknown, status = 200) => Response.json(body, { status });
  try {
    const token = request.headers.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
    if (!token) return json({ error: "Sign in to upload documents." }, 401);
    const len = Number(request.headers.get("content-length") ?? 0);
    if (len > MAX_UPLOAD_BYTES + 64 * 1024) return json({ error: "The file is larger than 4 MB. Split it or upload a smaller file." }, 413);

    let form: FormData;
    try { form = await request.formData(); } catch { return json({ error: "Send the file as multipart form data." }, 400); }
    const org = String(form.get("org") ?? "");
    const file = form.get("file");
    if (!UUID.test(org)) return json({ error: "Pick a workspace first." }, 400);
    if (!(file instanceof Blob)) return json({ error: "Attach a file." }, 400);
    if (file.size > MAX_UPLOAD_BYTES) return json({ error: "The file is larger than 4 MB. Split it or upload a smaller file." }, 413);

    let member: boolean;
    try { member = await deps.isMember(token, org); } catch { return json({ error: "Your session ended or the workspace could not be checked. Sign in again." }, 401); }
    if (!member) return json({ error: "Workspace not found, or you are not a member of it." }, 404);

    const name = (file instanceof File && file.name) ? file.name : "Uploaded document";
    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await extractUpload({ name, bytes }, {
      textract: deps.textract,
      pdf: deps.pdf,
      reserveQuota: (pages) => deps.reserveQuota(token, org, pages),
      settleQuota: deps.settleQuota ? (reservation, ok) => deps.settleQuota!(token, reservation, ok) : undefined,
    });
    return json(result);
  } catch (err) {
    if (err instanceof UploadError) return json({ error: err.message }, err.status);
    return json({ error: "The document could not be processed. Try again, or upload a text file." }, 500);
  }
}

export { TEXTRACT_DAILY_PAGE_LIMIT };
