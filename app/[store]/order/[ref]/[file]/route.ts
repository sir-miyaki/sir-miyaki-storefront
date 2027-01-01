// The shopper's PDFs of a paid order (DOC-shop-invoice, DOC-shop-receipt),
// downloaded from ST-receipt and GN-order-detail:
// /<store>/order/<reference>/INV-<code>.pdf or RCT-<code>.pdf. The same
// access rule as ST-receipt (lib/shop/receipts.ts); a missing, unpaid or
// another shopper's order, and any other name, get the same plain 404, so
// nothing tells whether an order exists. Limited per visitor.
import type { NextRequest } from "next/server";
import { renderDocumentPdf } from "@/lib/documents/pdf";
import { orderDocFiles } from "@/lib/dashboard/order-documents";
import { DOWNLOAD_LIMIT } from "@/lib/plan-documents";
import { clientIp, hit, rateLimitEnabled } from "@/lib/rate-limit";
import { shopInvoiceSpec, shopReceiptSpec, shopperOrderAccess } from "@/lib/shop/receipts";
import { isReference } from "@/lib/shop/reference";
import { loadStore } from "@/lib/shop/store";
import { SLUG_RE } from "@/lib/routes";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(req: NextRequest, { params }: { params: Promise<{ store: string; ref: string; file: string }> }): Promise<Response> {
  const { store: slug, ref, file } = await params;
  if (!SLUG_RE.test(slug) || !isReference(ref)) return notFound();
  const names = orderDocFiles(ref);
  if (file !== names.invoice && file !== names.receipt) return notFound();
  if (rateLimitEnabled() && !hit(`shop-pdf:${clientIp(req.headers)}`, DOWNLOAD_LIMIT).ok) {
    return new Response("Too many downloads. Try again in a few minutes.", { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "600" } });
  }
  const store = await loadStore(slug);
  if (!store || store.status !== "open") return notFound();
  const access = await shopperOrderAccess(store, ref);
  if (!access.ok) return notFound();
  const spec = file === names.invoice ? shopInvoiceSpec(access.ctx) : shopReceiptSpec(access.ctx);
  const pdf = await renderDocumentPdf(spec, { createdAt: access.ctx.order.paidAt });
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
