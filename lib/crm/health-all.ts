// Health for every store at once (CO-overview, Stores, CO-search, CO-alerts),
// with the same rules as one client profile (storeHealth in lib/crm/profile.ts)
// and a fixed number of queries however many stores there are. Callers must
// have passed requireAdmin().
import { prisma } from "@/lib/db";
import { planEvent, storeHealth, type Health, type PlanEvent } from "@/lib/crm/profile";

/** The most stores the CRM reads at once; Kgosi is far below it. */
export const STORE_CAP = 2000;
/** Plan notices read per store for the health checks. */
const EVENTS_PER_STORE = 20;

export const storeSelect = {
  id: true,
  name: true,
  slug: true,
  kind: true,
  status: true,
  isDemo: true,
  createdAt: true,
  pendingOwnerEmail: true,
  subscription: true,
  members: { where: { role: "owner" }, orderBy: { createdAt: "asc" }, select: { createdAt: true, user: { select: { id: true, name: true, email: true } } } },
  _count: { select: { products: true } },
} as const;

type StoreRow = Awaited<ReturnType<typeof loadStores>>[number];

export interface StoreWithHealth {
  store: StoreRow;
  health: Health;
  lastPaidOrderAt: Date | null;
  ownerLastActiveAt: Date | null;
  planEvents: PlanEvent[];
}

function loadStores(ids?: string[]) {
  return prisma.store.findMany({
    where: { status: { not: "setup" }, ...(ids ? { id: { in: ids } } : {}) },
    orderBy: { createdAt: "desc" },
    take: STORE_CAP,
    select: storeSelect,
  });
}

/** Every store (or the ones named), newest first, each with its health. */
export async function storesWithHealth(now = new Date(), ids?: string[]): Promise<StoreWithHealth[]> {
  const stores = await loadStores(ids);
  if (stores.length === 0) return [];
  const storeIds = stores.map((s) => s.id);
  const ownerIds = [...new Set(stores.flatMap((s) => s.members.map((m) => m.user.id)))];
  const [lastOrders, sessions, events] = await Promise.all([
    prisma.storeOrder.groupBy({ by: ["storeId"], where: { storeId: { in: storeIds }, status: { in: ["paid", "fulfilled"] } }, _max: { createdAt: true } }),
    ownerIds.length > 0 ? prisma.session.groupBy({ by: ["userId"], where: { userId: { in: ownerIds } }, _max: { updatedAt: true } }) : Promise.resolve([]),
    prisma.paymentEvent.findMany({
      where: { refId: { in: [...storeIds, ...storeIds.map((id) => `s_${id}`)] }, kind: { not: "order" } },
      orderBy: { createdAt: "desc" },
      take: storeIds.length * EVENTS_PER_STORE,
      select: { id: true, refId: true, valid: true, reason: true, payload: true, createdAt: true },
    }),
  ]);
  const lastOrder = new Map(lastOrders.map((o) => [o.storeId, o._max.createdAt]));
  const lastSeen = new Map(sessions.map((s) => [s.userId, s._max.updatedAt]));
  const byStore = new Map<string, PlanEvent[]>();
  for (const e of events) {
    const id = e.refId.startsWith("s_") ? e.refId.slice(2) : e.refId;
    const list = byStore.get(id) ?? [];
    if (list.length < EVENTS_PER_STORE) list.push(planEvent(e));
    byStore.set(id, list);
  }
  return stores.map((store) => {
    const seen = store.members.map((m) => lastSeen.get(m.user.id)).filter((d): d is Date => d instanceof Date);
    const ownerLastActiveAt = seen.length > 0 ? new Date(Math.max(...seen.map((d) => d.getTime()))) : null;
    const lastPaidOrderAt = lastOrder.get(store.id) ?? null;
    const planEvents = byStore.get(store.id) ?? [];
    const health = storeHealth(
      { store, sub: store.subscription, productCount: store._count.products, lastOrderAt: lastPaidOrderAt, ownerCount: store.members.length, ownerLastActiveAt, planEvents },
      now,
    );
    return { store, health, lastPaidOrderAt, ownerLastActiveAt, planEvents };
  });
}
