// Kgosi CRM read models. Callers must have passed requireAdmin().
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { holdEndedPlans } from "@/lib/billing";

export const LIST_LIMIT = 200;

export function cleanQuery(q: unknown): string {
  if (typeof q !== "string") return "";
  return q.replace(/[\u0000-\u001f]/g, "").trim().slice(0, 100);
}

export async function storeStats() {
  // Stores whose cancelled plan has run out count as on hold from here on.
  await holdEndedPlans();
  const [stores, trialing, paying, cancelled, onHold, waitingForCard] = await Promise.all([
    prisma.store.count(),
    prisma.storeSubscription.count({ where: { status: "trialing" } }),
    prisma.storeSubscription.count({ where: { status: "active", complimentary: false } }),
    prisma.storeSubscription.count({ where: { status: "cancelled" } }),
    prisma.store.count({ where: { status: "on_hold" } }),
    prisma.storeSubscription.count({ where: { status: "pending_card", complimentary: false } }),
  ]);
  return { stores, trialing, paying, cancelled, onHold, waitingForCard };
}

export async function listStores(q: string) {
  const where: Prisma.StoreWhereInput = q
    ? {
        OR: [
          { name: { contains: q, mode: "insensitive" } },
          { slug: { contains: q.toLowerCase() } },
          { pendingOwnerEmail: { contains: q.toLowerCase() } },
          { members: { some: { role: "owner", user: { email: { contains: q, mode: "insensitive" } } } } },
        ],
      }
    : {};
  return prisma.store.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
    include: {
      subscription: true,
      members: { where: { role: "owner" }, include: { user: { select: { email: true } } } },
      _count: { select: { products: true } },
    },
  });
}

/** Refs a PaymentEvent may carry for this store: the plan's m_payment_id
 *  ("s_<storeId>"), the store id, or one of its orders. */
function storeRefIds(storeId: string, orders: Array<{ id: string; reference: string }>): string[] {
  return [`s_${storeId}`, storeId, ...orders.flatMap((o) => [o.id, o.reference])];
}

export async function getStoreDetail(id: string) {
  const store = await prisma.store.findUnique({
    where: { id },
    include: {
      subscription: true,
      members: { include: { user: { select: { id: true, email: true, name: true } } }, orderBy: { createdAt: "asc" } },
      _count: { select: { products: true, orders: true } },
    },
  });
  if (!store) return null;
  const [orders, emails, refOrders] = await Promise.all([
    prisma.storeOrder.findMany({
      where: { storeId: id },
      orderBy: { createdAt: "desc" },
      take: 10,
      select: { id: true, reference: true, totalCents: true, status: true, createdAt: true },
    }),
    prisma.emailOutbox.findMany({
      where: { storeId: id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, to: true, subject: true, kind: true, sendAfter: true, sentAt: true },
    }),
    prisma.storeOrder.findMany({
      where: { storeId: id },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, reference: true },
    }),
  ]);
  const payments = await prisma.paymentEvent.findMany({
    where: { refId: { in: storeRefIds(id, refOrders) } },
    orderBy: { createdAt: "desc" },
    take: 20,
  });
  return { store, orders, emails, payments: payments.map(paymentRow) };
}

export async function listEmails() {
  const rows = await prisma.emailOutbox.findMany({
    orderBy: { createdAt: "desc" },
    take: LIST_LIMIT,
    select: { id: true, to: true, subject: true, kind: true, storeId: true, sendAfter: true, sentAt: true, createdAt: true },
  });
  const names = await storeNames(rows.map((r) => r.storeId));
  return rows.map((r) => ({ ...r, store: r.storeId ? names.get(r.storeId) ?? null : null }));
}

export async function getEmail(id: string) {
  const row = await prisma.emailOutbox.findUnique({ where: { id } });
  if (!row) return null;
  const names = await storeNames([row.storeId]);
  return { ...row, store: row.storeId ? names.get(row.storeId) ?? null : null };
}

async function storeNames(ids: Array<string | null>) {
  const unique = [...new Set(ids.filter((x): x is string => !!x))];
  if (unique.length === 0) return new Map<string, { id: string; name: string }>();
  const stores = await prisma.store.findMany({ where: { id: { in: unique } }, select: { id: true, name: true } });
  return new Map(stores.map((s) => [s.id, s]));
}

/** Only payment_status and amount_gross are ever read out of a PayFast payload. */
export function payloadSummary(payload: unknown): { paymentStatus: string | null; amountGross: string | null } {
  const pick = (key: string): string | null => {
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
    const v = (payload as Record<string, unknown>)[key];
    if (typeof v !== "string" && typeof v !== "number") return null;
    return String(v).slice(0, 40);
  };
  return { paymentStatus: pick("payment_status"), amountGross: pick("amount_gross") };
}

function paymentRow(e: { id: string; kind: string; refId: string; valid: boolean; reason: string | null; payload: unknown; createdAt: Date }) {
  const { paymentStatus, amountGross } = payloadSummary(e.payload);
  return { id: e.id, kind: e.kind, refId: e.refId, valid: e.valid, reason: e.reason, createdAt: e.createdAt, paymentStatus, amountGross };
}

export type PaymentRow = ReturnType<typeof paymentRow>;

export async function listPayments() {
  const rows = await prisma.paymentEvent.findMany({ orderBy: { createdAt: "desc" }, take: LIST_LIMIT });
  return rows.map(paymentRow);
}

export async function listUsers() {
  return prisma.user.findMany({
    orderBy: { createdAt: "desc" },
    take: 500,
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      createdAt: true,
      memberships: { select: { role: true, store: { select: { id: true, name: true, slug: true } } } },
    },
  });
}
