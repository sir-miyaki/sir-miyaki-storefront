// A signed-in shopper's orders in one store (server only): the account's
// orders list and GN-order-detail. A shopper's orders are the ones placed
// while signed in to this store (StoreOrder.shopperId, set from the session at
// checkout, never from a form), so both the store and the shopper are in
// every query: another shopper's or another store's order is never found.
import { prisma } from "@/lib/db";
import { buyAgainView } from "./buy-again";
import { groceryShelf } from "./buy-again-data";
import { isReference } from "./reference";

/** The most orders the list shows, newest first. */
export const MAX_LISTED = 100;

export interface ListedOrder {
  reference: string;
  status: string;
  createdAt: Date;
  totalCents: number;
  lines: number;
  sentAt: Date | null;
  deliveredAt: Date | null;
  collect: boolean;
  readyAt: Date | null;
  collectedAt: Date | null;
}

export async function shopperOrders(storeId: string, shopperId: string): Promise<ListedOrder[]> {
  const rows = await prisma.storeOrder.findMany({
    where: { storeId, shopperId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: MAX_LISTED,
    select: { reference: true, status: true, createdAt: true, totalCents: true, sentAt: true, deliveredAt: true, collect: true, readyAt: true, collectedAt: true, _count: { select: { lines: true } } },
  });
  return rows.map((r) => ({ reference: r.reference, status: r.status, createdAt: r.createdAt, totalCents: r.totalCents, lines: r._count.lines, sentAt: r.sentAt, deliveredAt: r.deliveredAt, collect: r.collect, readyAt: r.readyAt, collectedAt: r.collectedAt }));
}

/** One of the shopper's paid orders, for GN-order-detail; null for any other
 *  (not theirs, not this store's, or not paid: only lib/shop/paid.ts marks
 *  an order paid, after a verified payment). */
export async function shopperPaidOrder(storeId: string, shopperId: string, reference: string) {
  if (!isReference(reference)) return null;
  return prisma.storeOrder.findFirst({
    where: { storeId, shopperId, reference, status: { in: ["paid", "fulfilled"] }, paidAt: { not: null } },
    select: {
      reference: true,
      status: true,
      name: true,
      address: true,
      collect: true,
      createdAt: true,
      paidAt: true,
      sentAt: true,
      deliveredAt: true,
      paymentProvider: true,
      subtotalCents: true,
      deliveryCents: true,
      discountCode: true,
      discountCents: true,
      totalCents: true,
      slotDate: true,
      slotStartMinute: true,
      slotEndMinute: true,
      lines: { select: { productId: true, name: true, size: true, qty: true, unitCents: true }, orderBy: { id: "asc" } },
    },
  });
}

/** "Add all to bag again": the order's lines that can be added now, at
 *  today's stock (the same rule as GN-buyagain's "Add your last order again"). */
export async function orderBagItems(storeId: string, lines: { productId: string | null; size: string; qty: number }[]) {
  return buyAgainView([{ placedAt: new Date(), lines }], await groceryShelf(storeId)).lastOrder;
}
