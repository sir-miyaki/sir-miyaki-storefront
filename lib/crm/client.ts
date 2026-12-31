// The Kgosi CRM client profile (Profile, PhoneProfile): one store's health,
// totals, sales, plan, stage, owner, notes and history. Callers must have
// passed requireAdmin().
import { prisma } from "@/lib/db";
import { trialEndsAt } from "@/lib/billing";
import { formatRand, getPlan, PLAN_RETRY_DAYS } from "@/lib/plans";
import { dayKey, series, type DayTotal, type FigureInputs, type Range } from "@/lib/dashboard/figures";
import { getStoreDetail } from "@/lib/crm/queries";
import { getStoreProfile } from "@/lib/crm/profile";
import { weeklyOrders } from "@/lib/crm/store-table";

const DAY = 86_400_000;
export const NOTES_SHOWN = 20;
export const NOTE_MAX = 1000;

export type Stage = "Trial" | "Paying" | "Needs help" | "On hold";
export const STAGES: Stage[] = ["Trial", "Paying", "Needs help", "On hold"];

/** "18 Dec 2026" */
export function longDay(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Johannesburg" }).format(d);
}
/** "15 Dec, 06:00" */
export function dayTime(d: Date): string {
  const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg" }).format(d);
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Africa/Johannesburg" }).format(d);
  return `${day}, ${time}`;
}

export async function loadClient(storeId: string, range: Range, now = new Date()) {
  const detail = await getStoreDetail(storeId);
  if (!detail) return null;
  const profile = await getStoreProfile(detail, now);
  const { store } = detail;
  const sub = store.subscription;
  const since = new Date(now.getTime() - 400 * DAY);
  const [paidAll, paidRecent, planPaid, notes, credit, weeks] = await Promise.all([
    prisma.storeOrder.aggregate({ where: { storeId, status: { in: ["paid", "fulfilled"] } }, _sum: { totalCents: true }, _count: true }),
    prisma.storeOrder.findMany({ where: { storeId, status: { in: ["paid", "fulfilled"] }, createdAt: { gte: since } }, select: { totalCents: true, createdAt: true } }),
    prisma.planPayment.aggregate({ where: { storeId }, _sum: { amountCents: true } }),
    prisma.crmNote.findMany({ where: { storeId }, orderBy: { createdAt: "desc" }, take: NOTES_SHOWN }),
    prisma.crmCredit.findFirst({ where: { storeId, kind: "credit" }, orderBy: { createdAt: "desc" } }),
    weeklyOrders([storeId], now),
  ]);
  const sales = new Map<string, DayTotal>();
  for (const o of paidRecent) {
    const k = dayKey(o.createdAt);
    const t = sales.get(k) ?? { cents: 0, orders: 0 };
    sales.set(k, { cents: t.cents + o.totalCents, orders: t.orders + 1 });
  }
  const inputs: FigureInputs = { now, sales, visits: new Map(), storeMadeAt: store.createdAt };

  const verdict = profile.health.verdict;
  const stage: Stage = store.status === "on_hold" ? "On hold" : verdict !== "Healthy" ? "Needs help" : sub?.status === "active" ? "Paying" : "Trial";

  // The Plan panel's rows, as drawn: what the plan is now and what comes next.
  const plan = sub ? getPlan(sub.plan) : null;
  const rows: { label: string; value: string; phone?: boolean }[] = [];
  let planCovered = false;
  let canRemind = false;
  if (sub && plan) {
    const failed = profile.health.reasons.find((r) => r.check === "Charges" && r.severity === "risk");
    const status = sub.complimentary
      ? "Complimentary"
      : failed
        ? "Payment failed"
        : sub.status === "active"
          ? "Paying"
          : sub.status === "trialing"
            ? "On trial"
            : sub.status === "pending_card"
              ? "Waiting for a card"
              : sub.status === "cancelled"
                ? "Cancelled"
                : sub.status;
    // CF-done: a credit given since the failed charge, for the whole month's
    // amount, covers that charge. The panel then reads as drawn there.
    const covered = !!(failed && sub.chargeFailedAt && credit && credit.createdAt >= sub.chargeFailedAt && credit.amountCents >= sub.amountCents);
    rows.push({ label: "Plan", value: `${plan.name}, ${formatRand(sub.amountCents)} a month`, phone: true });
    if (covered && sub.chargeFailedAt && credit) {
      rows.push({ label: "Status", value: "Covered by credit", phone: true });
      rows.push({ label: "Next charge", value: longDay(addMonth(sub.chargeFailedAt)), phone: true });
      rows.push({ label: "Credit", value: `${formatRand(credit.amountCents)}, used on ${shortDay(credit.createdAt)}`, phone: true });
    } else {
      rows.push({ label: "Status", value: status });
      rows.push({ label: "Card added", value: sub.cardAddedAt ? longDay(sub.cardAddedAt) : "No card yet", phone: true });
      if (failed && sub.chargeFailedAt) rows.push({ label: "Next try", value: longDay(new Date(sub.chargeFailedAt.getTime() + PLAN_RETRY_DAYS * DAY)), phone: true });
      else if (sub.status === "active" && sub.paidUntil) rows.push({ label: "Next charge", value: longDay(sub.paidUntil), phone: true });
      const end = trialEndsAt(sub);
      if (sub.status !== "pending_card") rows.push({ label: end.getTime() <= now.getTime() ? "Trial ended" : "Trial ends", value: longDay(end) });
      rows.push({ label: "Credit", value: credit ? `${formatRand(credit.amountCents)}, given on ${longDay(credit.createdAt)}` : "None", phone: true });
    }
    planCovered = covered;
    canRemind = !!(failed && sub.chargeFailedAt && sub.cardAddedAt && sub.status !== "cancelled" && !sub.complimentary);
  }

  const owner = store.members.find((m) => m.role === "owner")?.user ?? null;
  return {
    detail,
    profile,
    store,
    sub,
    totals: {
      sales: paidAll._sum.totalCents ?? 0,
      paidOrders: paidAll._count,
      products: store._count.products,
      planPaid: planPaid._sum.amountCents ?? 0,
    },
    sales: series(inputs, range),
    inputs,
    weeks: weeks.get(storeId) ?? [0, 0, 0, 0, 0, 0, 0, 0],
    stage,
    planRows: rows,
    planCovered,
    canRemind,
    owner,
    notes,
  };
}

export type ClientData = NonNullable<Awaited<ReturnType<typeof loadClient>>>;

/** The week starts of the last 8 weeks, oldest first, for the bar labels. */
export function weekStarts(now = new Date()): Date[] {
  return Array.from({ length: 8 }, (_, i) => new Date(now.getTime() - (8 - i) * 7 * DAY + DAY));
}

/** The bar chart's bars in its 400 by 240 box (Profile, Paid orders per week). */
export function drawBars(values: number[]) {
  const top = Math.max(4, Math.ceil(Math.max(...values, 0) / 2) * 2);
  const left = 40;
  const right = 392;
  const base = 210;
  const height = 194;
  const slot = (right - left) / values.length;
  const ticks = [0, 1, 2, 3, 4].map((i) => ({ value: (top / 4) * (4 - i), y: 16 + (height / 4) * i }));
  const bars = values.map((v, i) => {
    const x = left + i * slot + 8.4;
    const w = slot - 16.8;
    const y = base - (v / top) * height;
    const r = Math.min(4, (base - y) / 2);
    const d = v === 0 ? "" : `M${x.toFixed(1)},${base.toFixed(1)} L${x.toFixed(1)},${(y + r).toFixed(1)} Q${x.toFixed(1)},${y.toFixed(1)} ${(x + r).toFixed(1)},${y.toFixed(1)} L${(x + w - r).toFixed(1)},${y.toFixed(1)} Q${(x + w).toFixed(1)},${y.toFixed(1)} ${(x + w).toFixed(1)},${(y + r).toFixed(1)} L${(x + w).toFixed(1)},${base.toFixed(1)} Z`;
    return { d, hitX: left + i * slot, slot, mid: left + i * slot + slot / 2, value: v };
  });
  return { ticks, bars, left, right, base };
}

/** The same day a calendar month on (15 Dec to 15 Jan), kept inside the month. */
export function addMonth(d: Date): Date {
  const n = new Date(d.getTime());
  const day = n.getUTCDate();
  n.setUTCDate(1);
  n.setUTCMonth(n.getUTCMonth() + 1);
  const last = new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() + 1, 0)).getUTCDate();
  n.setUTCDate(Math.min(day, last));
  return n;
}

/** "18 Dec", in South African time. */
export function shortDay(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg" }).format(d);
}
