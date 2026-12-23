// The PDF of a plan invoice or receipt (DOC-plan-invoice, DOC-plan-receipt),
// downloaded from the Plan tab: /dashboard/<slug>/plan/KGB-0042.pdf.
// Owners of the store only. Anyone else, and any number that isn't one of
// this store's payments, gets the same plain 404, so nothing tells whether a
// payment exists.
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getViewer } from "@/lib/platform";
import { renderDocumentPdf } from "@/lib/documents/pdf";
import { loadPlanDocument, planInvoiceSpec, planReceiptSpec } from "@/lib/plan-documents";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** KGB-0042.pdf (invoice) or KGR-0042.pdf (receipt). */
const FILE_RE = /^KG([BR])-(\d{4,9})\.pdf$/;
const SLUG_RE = /^[a-z0-9-]{1,64}$/;

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string; file: string }> }): Promise<Response> {
  const { slug, file } = await params;
  const match = FILE_RE.exec(file);
  if (!match || !SLUG_RE.test(slug)) return notFound();
  const viewer = await getViewer();
  if (!viewer) return notFound();
  const store = await prisma.store.findUnique({ where: { slug }, select: { id: true } });
  if (!store) return notFound();
  const member = await prisma.storeMember.findUnique({
    where: { storeId_userId: { storeId: store.id, userId: viewer.id } },
    select: { role: true },
  });
  if (member?.role !== "owner") return notFound();
  const ctx = await loadPlanDocument(store.id, Number(match[2]));
  if (!ctx) return notFound();
  const spec = match[1] === "B" ? planInvoiceSpec(ctx) : planReceiptSpec(ctx);
  const pdf = await renderDocumentPdf(spec, { createdAt: ctx.payment.paidAt });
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
