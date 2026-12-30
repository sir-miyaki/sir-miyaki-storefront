// The owner's Customers list (build plan step 14; OS-customers, -none,
// -loading and their phone versions): "Shoppers who have an account in your
// store or have ordered." A customer is a shopper account in this store, or
// an email that paid for an order here without one; a guest's orders join
// the account with the same email. Orders and Spent count paid orders only
// (paid, and paid then sent), the same orders the Overview counts. Every
// query is scoped by the store's id. The owner's alone: a shopper's details
// are shown to no one else (the page checks the owner from the server session).
import { prisma } from "@/lib/db";
import { formatRand } from "@/lib/plans";
import { shortName } from "./alerts";
import { DOCUMENT_STATUSES, shortDay } from "./order-documents";

/** The most customers the page lists (newest order first). */
export const CUSTOMER_LIMIT = 500;
/** The most paid orders read to build the list. */
export const ORDER_SCAN = 20_000;
/** The most shopper accounts read. */
export const SHOPPER_SCAN = 5_000;

export interface CustomerRow {
  key: string;
  /** "Lerato M.": first name and the last name's first letter. */
  name: string;
  orders: number;
  spentCents: number;
  lastOrderAt: Date | null;
  /** The customer's newest paid order (FE-detail), or null with none. */
  href: string | null;
}

interface Acc {
  key: string;
  name: string;
  orders: number;
  spentCents: number;
  last: { at: Date; reference: string } | null;
  joined: Date;
}

export async function storeCustomers(store: { id: string; slug: string }, limit = CUSTOMER_LIMIT): Promise<CustomerRow[]> {
  const [shoppers, orders] = await Promise.all([
    prisma.shopper.findMany({
      where: { storeId: store.id },
      select: { id: true, email: true, firstName: true, lastName: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: SHOPPER_SCAN,
    }),
    prisma.storeOrder.findMany({
      where: { storeId: store.id, status: { in: [...DOCUMENT_STATUSES] } },
      select: { reference: true, email: true, name: true, shopperId: true, totalCents: true, paidAt: true, createdAt: true },
      orderBy: { createdAt: "desc" },
      take: ORDER_SCAN,
    }),
  ]);
  const byKey = new Map<string, Acc>();
  const keyOfEmail = new Map<string, string>();
  for (const s of shoppers) {
    const key = `s:${s.id}`;
    byKey.set(key, { key, name: shortName(`${s.firstName} ${s.lastName}`), orders: 0, spentCents: 0, last: null, joined: s.createdAt });
    keyOfEmail.set(s.email.trim().toLowerCase(), key);
  }
  for (const o of orders) {
    const email = o.email.trim().toLowerCase();
    const key = (o.shopperId && byKey.has(`s:${o.shopperId}`) ? `s:${o.shopperId}` : keyOfEmail.get(email)) ?? `e:${email}`;
    const at = o.paidAt ?? o.createdAt;
    let acc = byKey.get(key);
    if (!acc) {
      acc = { key, name: shortName(o.name), orders: 0, spentCents: 0, last: null, joined: at };
      byKey.set(key, acc);
      keyOfEmail.set(email, key);
    }
    acc.orders += 1;
    acc.spentCents += o.totalCents;
    if (!acc.last || at > acc.last.at) acc.last = { at, reference: o.reference };
  }
  const base = `/dashboard/${store.slug}/orders`;
  return [...byKey.values()]
    .sort((a, b) => {
      if (a.last && b.last) return b.last.at.getTime() - a.last.at.getTime();
      if (a.last) return -1;
      if (b.last) return 1;
      return b.joined.getTime() - a.joined.getTime();
    })
    .slice(0, limit)
    .map((a) => ({
      key: a.key,
      name: a.name || "Shopper",
      orders: a.orders,
      spentCents: a.spentCents,
      lastOrderAt: a.last?.at ?? null,
      href: a.last ? `${base}/${encodeURIComponent(a.last.reference)}` : null,
    }));
}

/** The words a row shows: "4", "R2,940", "17 Dec" (or "None yet" with no order). */
export function customerCells(row: CustomerRow): { orders: string; spent: string; last: string } {
  return {
    orders: String(row.orders),
    spent: formatRand(row.spentCents),
    // Not drawn: an account with no order yet. Plain stand-in.
    last: row.lastOrderAt ? shortDay(row.lastOrderAt) : "None yet",
  };
}

export { CUSTOMER_WORDS } from "./customers-words";
