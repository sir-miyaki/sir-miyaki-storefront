// The Kgosi CRM's Payments and plans page (Billing, /crm/payments): what
// Kgosi collected each month, the failed plan charges, the refunds and
// credits recorded in the CRM, and how many stores are on each plan. Read
// from the stores' own data; nothing here moves money. Server only: callers
// must have passed requireAdmin().
import { prisma } from "@/lib/db";
import { PAYFAST_RETRY_DAYS } from "@/lib/billing";
import { planEvent } from "@/lib/crm/profile";
import { getPlan } from "@/lib/plans";
import { bucketMonths, monthsBack, type BillingRange, type MonthBucket } from "@/lib/crm/billing-words";

const DAY = 86_400_000;
/** At most this many failed charges, and refunds or credits, are listed. */
export const BILLING_ROWS = 50;

export interface FailedCharge {
  storeId: string;
  storeName: string;
  plan: string;
  amountCents: number;
  failedOn: Date;
  tries: number;
  nextTry: Date;
}

export interface CreditRow {
  id: string;
  kind: "credit" | "refund";
  storeId: string;
  storeName: string;
  amountCents: number;
  reason: string;
  byName: string;
  createdAt: Date;
}

export interface BillingData {
  monthName: string;
  collectedCents: number;
  chargeCount: number;
  failed: FailedCharge[];
  failedCents: number;
  refundsCents: number;
  creditsCents: number;
  credits: CreditRow[];
  collected: MonthBucket[];
  failedMonths: MonthBucket[];
  planCounts: Record<string, number>;
}

const nameOf = (s: { name: string | null; slug: string }) => s.name?.trim() || `kgosi.shop/${s.slug}`;

export async function loadBilling(range: BillingRange, now = new Date()): Promise<BillingData> {
  const months = range === "12m" ? 12 : 6;
  const since = monthsBack(now, months - 1);
  const thisMonth = monthsBack(now, 0);
  const [payments, failingSubs, events, credits, plans] = await Promise.all([
    prisma.planPayment.findMany({ where: { paidAt: { gte: since } }, select: { amountCents: true, paidAt: true } }),
    prisma.storeSubscription.findMany({
      where: { chargeFailedAt: { not: null }, complimentary: false, status: { in: ["trialing", "active"] } },
      orderBy: { chargeFailedAt: "desc" },
      take: BILLING_ROWS,
      select: { storeId: true, plan: true, amountCents: true, chargeFailedAt: true, store: { select: { name: true, slug: true } } },
    }),
    prisma.paymentEvent.findMany({
      where: { kind: "subscription", valid: true, createdAt: { gte: since } },
      orderBy: { createdAt: "desc" },
      take: 5000,
      select: { id: true, refId: true, valid: true, reason: true, payload: true, createdAt: true },
    }),
    prisma.crmCredit.findMany({ where: { createdAt: { gte: thisMonth } }, orderBy: { createdAt: "desc" }, take: BILLING_ROWS }),
    prisma.storeSubscription.groupBy({ by: ["plan"], where: { status: { in: ["trialing", "active"] }, store: { status: { not: "setup" } } }, _count: { _all: true } }),
  ]);
  const failedEvents = events
    .map((e) => ({ storeId: e.refId.startsWith("s_") ? e.refId.slice(2) : e.refId, ev: planEvent(e) }))
    .filter((e) => e.ev.kind === "failed");

  const failed: FailedCharge[] = failingSubs.map((s) => {
    const first = s.chargeFailedAt as Date;
    const tries = failedEvents.filter((e) => e.storeId === s.storeId && e.ev.at.getTime() >= first.getTime() - 60_000);
    const lastTry = tries.reduce((d, e) => (e.ev.at > d ? e.ev.at : d), first);
    return {
      storeId: s.storeId,
      storeName: nameOf(s.store),
      plan: getPlan(s.plan).name,
      amountCents: s.amountCents,
      failedOn: first,
      tries: Math.max(1, tries.length),
      nextTry: new Date(lastTry.getTime() + PAYFAST_RETRY_DAYS * DAY),
    };
  });

  const storeIds = [...new Set(credits.map((c) => c.storeId))];
  const stores = storeIds.length ? await prisma.store.findMany({ where: { id: { in: storeIds } }, select: { id: true, name: true, slug: true } }) : [];
  const storeName = new Map(stores.map((s) => [s.id, nameOf(s)]));
  const creditRows: CreditRow[] = credits.map((c) => ({
    id: c.id,
    kind: c.kind === "refund" ? "refund" : "credit",
    storeId: c.storeId,
    storeName: storeName.get(c.storeId) ?? "A closed store",
    amountCents: c.amountCents,
    reason: c.reason,
    byName: c.byName,
    createdAt: c.createdAt,
  }));

  const collected = bucketMonths(payments, (p) => p.paidAt, (p) => p.amountCents, months, now);
  const thisKey = collected.at(-1)!;
  const charges = payments.filter((p) => p.paidAt >= thisMonth);
  const sum = (kind: string) => creditRows.filter((c) => c.kind === kind).reduce((n, c) => n + c.amountCents, 0);
  return {
    monthName: thisKey.long,
    collectedCents: thisKey.value,
    chargeCount: charges.length,
    failed,
    failedCents: failed.reduce((n, f) => n + f.amountCents, 0),
    refundsCents: sum("refund"),
    creditsCents: sum("credit"),
    credits: creditRows,
    collected,
    failedMonths: bucketMonths(failedEvents, (e) => e.ev.at, () => 1, months, now),
    planCounts: Object.fromEntries(plans.map((p) => [p.plan, p._count._all])),
  };
}

/** Every plan payment of the last 12 months, newest first, for the CSV. */
export async function planPaymentsForExport(now = new Date()) {
  const rows = await prisma.planPayment.findMany({
    where: { paidAt: { gte: monthsBack(now, 11) } },
    orderBy: { paidAt: "desc" },
    take: 5000,
    select: { number: true, plan: true, amountCents: true, paidAt: true, refundDue: true, store: { select: { name: true, slug: true } } },
  });
  return rows.map((r) => ({ number: r.number, store: nameOf(r.store), plan: getPlan(r.plan).name, amountCents: r.amountCents, paidAt: r.paidAt, refundDue: r.refundDue }));
}
