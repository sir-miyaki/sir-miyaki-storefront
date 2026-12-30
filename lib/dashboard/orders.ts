// A store's orders. Always scoped by storeId.
import { prisma } from "@/lib/db";
import type { StatusBadge } from "./stores";

export function listOrders(storeId: string) {
  return prisma.storeOrder.findMany({
    where: { storeId },
    orderBy: { createdAt: "desc" },
    take: 200,
    select: { id: true, reference: true, createdAt: true, name: true, totalCents: true, status: true },
  });
}

export function getOrder(storeId: string, reference: string) {
  if (!/^[A-Za-z0-9-]{1,40}$/.test(reference)) return Promise.resolve(null);
  return prisma.storeOrder.findFirst({
    where: { reference, storeId },
    include: { lines: { orderBy: { id: "asc" } } },
  });
}

/** Marks a paid collect-from-the-store order of this store as done. Only
 *  "paid" collect orders move; anything else (unpaid, already fulfilled,
 *  another store's) is refused. A delivery order is marked sent with its
 *  courier through FE-send instead (lib/dashboard/order-tracking.ts); step 11
 *  draws collection's own steps (OC-ready, OC-collected). */
export async function fulfilOrder(storeId: string, reference: string): Promise<boolean> {
  const res = await prisma.storeOrder.updateMany({
    where: { reference, storeId, status: "paid", collect: true },
    data: { status: "fulfilled" },
  });
  return res.count > 0;
}

export async function storeCounts(storeId: string): Promise<{ products: number; activeProducts: number; paidOrders: number }> {
  const [products, activeProducts, paidOrders] = await Promise.all([
    prisma.storeProduct.count({ where: { storeId } }),
    prisma.storeProduct.count({ where: { storeId, active: true } }),
    prisma.storeOrder.count({ where: { storeId, status: { in: ["paid", "fulfilled"] } } }),
  ]);
  return { products, activeProducts, paidOrders };
}

export function orderBadge(status: string): StatusBadge {
  switch (status) {
    case "pending_payment":
      return { label: "Waiting for payment", tone: "muted" };
    case "paid":
      return { label: "Paid", tone: "warn" };
    case "fulfilled":
      return { label: "Fulfilled", tone: "ok" };
    case "failed":
      return { label: "Payment failed", tone: "danger" };
    case "cancelled":
      return { label: "Cancelled", tone: "danger" };
    default:
      return { label: status, tone: "muted" };
  }
}
