// Reads what the Overview with figures shows (lib/dashboard/figures.ts) for
// one store. Always scoped by storeId. Server only.
import type { Store, StoreSubscription } from "@prisma/client";
import { prisma } from "@/lib/db";
import { pruneVisitTagsDaily } from "@/lib/visits";
import { shownTrialEnd } from "@/lib/billing";
import { paymentsLinked } from "@/lib/dashboard/overview";
import { LOW_STOCK, dayKey, shiftDay, trialEndsSoon, type DayTotal, type FigureInputs, type NeedFacts } from "@/lib/dashboard/figures";

const PAID = ["paid", "fulfilled"];
/** Orders still waiting for payment are shown for this long; older ones were
 *  left at the payment page. */
export const WAITING_HOURS = 48;

type FigureStore = Store & { subscription: StoreSubscription | null };

export async function loadFigures(store: FigureStore, now = new Date()): Promise<{ inputs: FigureInputs; facts: NeedFacts }> {
  const today = dayKey(now);
  // 13 months back covers the 12-month chart and the 30 days before the last 30.
  const from = new Date(Date.parse(`${shiftDay(today, 400)}T00:00:00Z`) - 2 * 3_600_000);
  // Loading the Overview also clears yesterday's visit tags (lib/visits.ts).
  await pruneVisitTagsDaily(now);
  const [paid, visitRows, toSendCount, toSend, products, waiting, low] = await Promise.all([
    prisma.storeOrder.findMany({
      where: { storeId: store.id, status: { in: PAID }, OR: [{ paidAt: { gte: from } }, { paidAt: null, createdAt: { gte: from } }] },
      select: { paidAt: true, createdAt: true, totalCents: true },
    }),
    prisma.storeVisitDay.findMany({ where: { storeId: store.id, day: { gte: new Date(`${shiftDay(today, 400)}T00:00:00Z`) } }, select: { day: true, count: true } }),
    prisma.storeOrder.count({ where: { storeId: store.id, status: "paid" } }),
    // The row names the two newest; the count says how many.
    prisma.storeOrder.findMany({ where: { storeId: store.id, status: "paid" }, orderBy: { createdAt: "desc" }, select: { reference: true }, take: 2 }),
    prisma.storeProduct.count({ where: { storeId: store.id } }),
    prisma.storeOrder.findMany({
      where: { storeId: store.id, status: "pending_payment", createdAt: { gte: new Date(now.getTime() - WAITING_HOURS * 3_600_000) } },
      orderBy: { createdAt: "desc" },
      select: { reference: true, paymentProvider: true },
      take: 5,
    }),
    prisma.storeProduct.findMany({
      where: { storeId: store.id, active: true, stock: { gt: 0, lte: LOW_STOCK } },
      orderBy: [{ stock: "asc" }, { name: "asc" }],
      select: { id: true, name: true, stock: true },
      take: 5,
    }),
  ]);

  const sales = new Map<string, DayTotal>();
  for (const o of paid) {
    const key = dayKey(o.paidAt ?? o.createdAt);
    const t = sales.get(key) ?? { cents: 0, orders: 0 };
    t.cents += o.totalCents;
    t.orders += 1;
    sales.set(key, t);
  }
  const visits = new Map<string, number>();
  for (const v of visitRows) visits.set(v.day.toISOString().slice(0, 10), v.count);

  const sub = store.subscription;
  const trialEnd = sub && !sub.complimentary && sub.status === "trialing" && sub.cardAddedAt ? shownTrialEnd(sub, now) : null;
  return {
    inputs: { now, sales, visits, storeMadeAt: store.createdAt },
    facts: {
      slug: store.slug,
      toSend: { count: toSendCount, refs: toSend.map((o) => o.reference) },
      paymentsLinked: paymentsLinked(store),
      products,
      waiting: waiting.map((w) => ({ reference: w.reference, provider: w.paymentProvider })),
      low,
      trial: trialEnd && sub && trialEndsSoon(trialEnd, now) ? { endsAt: trialEnd, amountCents: sub.amountCents } : null,
      now,
    },
  };
}
