// GN-buyagain's reads (server only). A shopper's orders are the ones placed
// while they were signed in to this store (StoreOrder.shopperId, set from the
// session at checkout), and only those a verified payment confirmed count:
// status paid or fulfilled with paidAt set. Another store's orders and another
// shopper's never match, as both ids are in the query.
import { prisma } from "@/lib/db";
import { activeProducts, storeAisles } from "./store";
import { groceryItem } from "./grocery";
import { availableFor } from "./view";
import { safeImageSrc } from "./theme";
import { buyAgainView, type BoughtOrder, type BuyAgainView, type ShelfProduct } from "./buy-again";

/** Order statuses a verified payment leads to. */
export const PAID_STATUSES = ["paid", "fulfilled"] as const;

/** The most paid orders read for the page, newest first. */
export const MAX_ORDERS = 200;

export async function paidOrders(storeId: string, shopperId: string): Promise<BoughtOrder[]> {
  const rows = await prisma.storeOrder.findMany({
    where: { storeId, shopperId, status: { in: [...PAID_STATUSES] }, paidAt: { not: null } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MAX_ORDERS,
    select: { createdAt: true, lines: { select: { productId: true, size: true, qty: true } } },
  });
  return rows.map((r) => ({ placedAt: r.createdAt, lines: r.lines }));
}

export async function buyAgainFor(storeId: string, shopperId: string): Promise<BuyAgainView> {
  const [orders, products, aisles] = await Promise.all([paidOrders(storeId, shopperId), activeProducts(storeId), storeAisles(storeId)]);
  const shelf: ShelfProduct[] = products.map((p) => {
    const item = groceryItem(p, aisles);
    return {
      id: p.id,
      slug: p.slug,
      name: p.name,
      priceCents: p.priceCents,
      compareAtCents: p.compareAtCents,
      soldBy: p.soldBy,
      unitAmount: p.unitAmount,
      unitApprox: p.unitApprox,
      image: safeImageSrc(p.imageUrl),
      stockOf: (size: string) => availableFor(p, size),
      group: item.group,
      icon: aisles.find((a) => a.id === item.aisleId)?.icon ?? "grocery",
    };
  });
  return buyAgainView(orders, shelf);
}
