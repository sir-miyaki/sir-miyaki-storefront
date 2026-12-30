// The PDF of a store order's invoice or receipt (DOC-order-invoice,
// DOC-order-receipt), downloaded from the order page:
// /dashboard/<slug>/orders/<reference>/INV-<code>.pdf or RCT-<code>.pdf.
// Owners of the store only, and only for a paid order. Anyone else, another
// store's order, an unpaid order and any wrong name get the same plain 404,
// so nothing tells whether an order exists.
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getViewer } from "@/lib/platform";
import { renderDocumentPdf } from "@/lib/documents/pdf";
import { loadOrderDocumentByRef, orderDocFiles, orderInvoiceSpec, orderReceiptSpec } from "@/lib/dashboard/order-documents";
import { DOWNLOAD_LIMIT } from "@/lib/plan-documents";
import { hit, rateLimitEnabled } from "@/lib/rate-limit";
import { SLUG_RE } from "@/lib/routes";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const REF_RE = /^[A-Za-z0-9-]{1,40}$/;

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string; ref: string; file: string }> }): Promise<Response> {
  const { slug, ref, file } = await params;
  if (!SLUG_RE.test(slug) || !REF_RE.test(ref)) return notFound();
  const names = orderDocFiles(ref);
  if (file !== names.invoice && file !== names.receipt) return notFound();
  const viewer = await getViewer();
  if (!viewer) return notFound();
  const store = await prisma.store.findUnique({ where: { slug }, select: { id: true } });
  if (!store) return notFound();
  const member = await prisma.storeMember.findUnique({
    where: { storeId_userId: { storeId: store.id, userId: viewer.id } },
    select: { role: true },
  });
  if (member?.role !== "owner") return notFound();
  if (rateLimitEnabled() && !hit(`order-pdf:${viewer.id}`, DOWNLOAD_LIMIT).ok) {
    return new Response("Too many downloads. Try again in a few minutes.", {
      status: 429,
      headers: { "Cache-Control": "no-store", "Retry-After": "600" },
    });
  }
  const ctx = await loadOrderDocumentByRef(store.id, ref);
  if (!ctx) return notFound();
  const spec = file === names.invoice ? orderInvoiceSpec(ctx) : orderReceiptSpec(ctx);
  const pdf = await renderDocumentPdf(spec, { createdAt: ctx.order.paidAt });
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
