import { userClient } from "@/lib/server/backendStore";
import { handleExtract } from "@/lib/documents/handleExtract";
import { readPdf } from "@/lib/documents/pdf";
import { detectDocumentText } from "@/lib/documents/textract";
import { TEXTRACT_DAILY_PAGE_LIMIT, TEXTRACT_GLOBAL_PAGE_LIMIT } from "@/lib/documents/extract";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function POST(request: Request) {
  return handleExtract(request, {
    async isMember(token, orgId) {
      const { data, error } = await userClient(token).from("organizations").select("id").eq("id", orgId).maybeSingle();
      if (error) throw new Error(error.message);
      return Boolean(data);
    },
    async reserveQuota(token, orgId, pages) {
      const { data, error } = await userClient(token).rpc("reserve_textract_pages", { p_org: orgId, p_pages: pages, p_limit: TEXTRACT_DAILY_PAGE_LIMIT, p_global_limit: TEXTRACT_GLOBAL_PAGE_LIMIT });
      if (error) throw new Error(error.message);
      const r = data as { allowed: boolean; used: number; limit: number; scope?: "workspace" | "global"; reservation?: string };
      return { allowed: Boolean(r?.allowed), used: Number(r?.used ?? 0), limit: Number(r?.limit ?? TEXTRACT_DAILY_PAGE_LIMIT), scope: r?.scope, reservation: r?.reservation ?? null };
    },
    async settleQuota(token, reservation, succeeded) {
      const { error } = await userClient(token).rpc("settle_textract_pages", { p_reservation: reservation, p_succeeded: succeeded });
      if (error) throw new Error(error.message);
    },
    textract: detectDocumentText,
    pdf: readPdf,
  });
}
