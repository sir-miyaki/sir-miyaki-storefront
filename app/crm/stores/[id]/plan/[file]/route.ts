// A store's plan invoice or receipt as a PDF, from the CRM's Plan payments
// (CI-billing's Download PDF): /crm/stores/<id>/plan/KGB-0042.pdf. Kgosi staff
// only; everyone else, and any number that isn't this store's, gets the same
// plain 404. The download is a sensitive read, so it is in the audit log.
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getViewer } from "@/lib/platform";
import { renderDocumentPdf } from "@/lib/documents/pdf";
import { DOWNLOAD_LIMIT, loadPlanDocument, planDocNumbers, planInvoiceSpec, planReceiptSpec } from "@/lib/plan-documents";
import { hit, rateLimitEnabled } from "@/lib/rate-limit";
import { recordAudit } from "@/lib/crm/audit";
import { staffActor } from "@/lib/crm/staff";
import { storeIdSchema } from "@/lib/crm/stores";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const FILE_RE = /^KG([BR])-(\d{4,9})\.pdf$/;
const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string; file: string }> }): Promise<Response> {
  const viewer = await getViewer();
  if (!viewer || viewer.role !== "kgosi_admin") return notFound();
  const { id, file } = await params;
  const match = FILE_RE.exec(file);
  const storeId = storeIdSchema.safeParse(id);
  if (!match || !storeId.success) return notFound();
  const number = Number(match[2]);
  const names = planDocNumbers(number);
  const kind = match[1] === "B" ? "invoice" : "receipt";
  if (file !== `${names[kind]}.pdf`) return notFound();
  if (rateLimitEnabled() && !hit(`crm-plan-pdf:${viewer.id}`, DOWNLOAD_LIMIT).ok) {
    return new Response("Too many downloads. Try again in a few minutes.", { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "600" } });
  }
  const ctx = await loadPlanDocument(storeId.data, number);
  if (!ctx) return notFound();
  const spec = kind === "invoice" ? planInvoiceSpec(ctx) : planReceiptSpec(ctx);
  const pdf = await renderDocumentPdf(spec, { createdAt: ctx.payment.paidAt });
  await prisma.$transaction((tx) =>
    recordAudit(tx, { actor: staffActor(viewer), action: "export.downloaded", storeId: storeId.data, item: ctx.store.name || `kgosi.shop/${ctx.store.slug}`, after: `${names[kind]}.pdf`, headers: req.headers }),
  );
  return new Response(new Uint8Array(pdf), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${spec.number}.pdf"`,
      "Content-Length": String(pdf.length),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
