// Export CSV on the Orders page (OwnerOrders): every order of the store.
// Owners of the store only; anyone else gets the same plain 404.
import type { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { getViewer } from "@/lib/platform";
import { ordersCsv, ordersCsvName } from "@/lib/dashboard/order-list";
import { DOWNLOAD_LIMIT } from "@/lib/plan-documents";
import { hit, rateLimitEnabled } from "@/lib/rate-limit";
import { SLUG_RE } from "@/lib/routes";

export const dynamic = "force-dynamic";

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function GET(_req: NextRequest, { params }: { params: Promise<{ slug: string }> }): Promise<Response> {
  const { slug } = await params;
  if (!SLUG_RE.test(slug)) return notFound();
  const viewer = await getViewer();
  if (!viewer) return notFound();
  const store = await prisma.store.findUnique({ where: { slug }, select: { id: true, slug: true } });
  if (!store) return notFound();
  const member = await prisma.storeMember.findUnique({
    where: { storeId_userId: { storeId: store.id, userId: viewer.id } },
    select: { role: true },
  });
  if (member?.role !== "owner") return notFound();
  if (rateLimitEnabled() && !hit(`orders-csv:${viewer.id}`, DOWNLOAD_LIMIT).ok) {
    return new Response("Too many downloads. Try again in a few minutes.", { status: 429, headers: { "Cache-Control": "no-store", "Retry-After": "600" } });
  }
  return new Response(await ordersCsv(store.id), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${ordersCsvName(store.slug)}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
