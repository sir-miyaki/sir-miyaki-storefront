// The Kgosi CRM home (CO-overview, CO-overview-p): four key figures, plan
// income over time and the stores that need the team today. Callers must
// have passed requireAdmin().
import { prisma } from "@/lib/db";
import { trialEndsAt } from "@/lib/billing";
import { dayKey, MONTHS_LONG, MONTHS_SHORT, series, type DayTotal, type FigureInputs, type Range, type Series } from "@/lib/dashboard/figures";
import type { HealthReason } from "@/lib/crm/profile";
import type { StoreWithHealth } from "@/lib/crm/health-all";
import type { ICON_NAMES } from "@/app/fonts";

type Icon = (typeof ICON_NAMES)[number];
const DAY = 86_400_000;

/** "2026-12" for a date, in South African time. */
export const monthKey = (d: Date) => dayKey(d).slice(0, 7);

/** The month before "2026-12": "2026-11". */
export function prevMonth(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

/** The last `n` months up to and including `key`, oldest first. */
export function lastMonths(key: string, n = 12): string[] {
  const out = [key];
  while (out.length < n) out.unshift(prevMonth(out[0]));
  return out;
}

const monthName = (key: string) => MONTHS_LONG[Number(key.slice(5, 7)) - 1];
const monthShort = (key: string) => MONTHS_SHORT[Number(key.slice(5, 7)) - 1];

/** "Kgosi CRM · Thursday 17 December" */
export function crmTodayKick(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-ZA", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Johannesburg" }).formatToParts(now);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  return `Kgosi CRM · ${part("weekday")} ${part("day")} ${part("month")}`;
}

export interface PlanPaymentFact {
  storeId: string;
  amountCents: number;
  paidAt: Date;
}

export interface KeyFigure {
  kick: string;
  icon: Icon;
  value: string;
  line: string;
  phoneLine: string;
  /** Twelve monthly values for the sparkline, or null when there is none. */
  spark: number[] | null;
  sparkLabel: string;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Paying: an active plan that isn't complimentary. */
const paying = (s: StoreWithHealth) => s.store.subscription?.status === "active" && !s.store.subscription.complimentary;

/** Of the stores whose trial ended by `at`, the share that has paid a plan charge by then. */
export function trialToPaid(stores: StoreWithHealth[], payments: PlanPaymentFact[], at: Date): number | null {
  const ended = stores.filter((s) => {
    const sub = s.store.subscription;
    return sub && !sub.complimentary && sub.status !== "pending_card" && trialEndsAt(sub).getTime() <= at.getTime();
  });
  if (ended.length === 0) return null;
  const paid = new Set(payments.filter((p) => p.paidAt.getTime() <= at.getTime()).map((p) => p.storeId));
  return Math.round((ended.filter((s) => paid.has(s.store.id)).length / ended.length) * 100);
}

/** The moment a month ends ("2026-11" → 1 Dec 2026 00:00 SAST, less a millisecond). */
export function monthEnd(key: string): Date {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(m === 12 ? y + 1 : y, m === 12 ? 0 : m, 1) - 2 * 3_600_000 - 1);
}

/** What the top reason of a store that needs the team is about. */
function reasonKind(r: HealthReason | undefined): "failed" | "quiet" | "other" {
  if (!r) return "other";
  if (r.check === "Charges" && r.severity === "risk") return "failed";
  if (r.check === "Orders" || r.check === "Owner") return "quiet";
  return "other";
}

export function needsYou(stores: StoreWithHealth[]): StoreWithHealth[] {
  const rank = { "At risk": 0, "Needs attention": 1, Healthy: 2 } as const;
  return stores.filter((s) => s.health.verdict !== "Healthy").sort((a, b) => rank[a.health.verdict] - rank[b.health.verdict]);
}

export const REASON_ICON: Record<string, Icon> = {
  Charges: "credit_card_off",
  Plan: "hourglass_bottom",
  Orders: "shopping_bag",
  Owner: "login",
  Products: "inventory_2",
  Store: "pause_circle",
};

export function keyFigures(stores: StoreWithHealth[], payments: PlanPaymentFact[], now = new Date()): KeyFigure[] {
  const thisMonth = monthKey(now);
  const months = lastMonths(thisMonth);
  const firstPaid = new Map<string, string>();
  for (const p of [...payments].sort((a, b) => a.paidAt.getTime() - b.paidAt.getTime())) if (!firstPaid.has(p.storeId)) firstPaid.set(p.storeId, monthKey(p.paidAt));

  const payingNow = stores.filter(paying);
  const joined = payingNow.filter((s) => firstPaid.get(s.store.id) === thisMonth).length;
  const payingSpark = months.map((m) => new Set(payments.filter((p) => monthKey(p.paidAt) === m).map((p) => p.storeId)).size);

  const trials = stores.filter((s) => s.store.subscription?.status === "trialing" && !s.store.subscription.complimentary);
  const endWeek = trials.filter((s) => {
    const left = trialEndsAt(s.store.subscription!).getTime() - now.getTime();
    return left >= 0 && left <= 7 * DAY;
  }).length;
  const trialSpark = months.map((m) => stores.filter((s) => s.store.subscription && monthKey(s.store.subscription.createdAt) === m).length);

  const rate = trialToPaid(stores, payments, now);
  const before = trialToPaid(stores, payments, monthEnd(prevMonth(thisMonth)));
  const last = prevMonth(thisMonth);
  let rateLine = "No trials have ended yet";
  let ratePhone = "None ended yet";
  if (rate !== null && before !== null && rate !== before) {
    rateLine = `${rate > before ? "Up" : "Down"} from ${before}% in ${monthName(last)}`;
    ratePhone = `${rate > before ? "Up" : "Down"} from ${before}% in ${monthShort(last)}`;
  } else if (rate !== null && before !== null) {
    rateLine = `The same as in ${monthName(last)}`;
    ratePhone = `Same as ${monthShort(last)}`;
  } else if (rate !== null) {
    rateLine = "The first trials to end";
    ratePhone = "First trials ended";
  }
  const rateSpark = months.map((m) => trialToPaid(stores, payments, m === thisMonth ? now : monthEnd(m)) ?? 0);

  const need = needsYou(stores);
  const failed = need.filter((s) => reasonKind(s.health.reasons[0]) === "failed").length;
  const quiet = need.filter((s) => reasonKind(s.health.reasons[0]) === "quiet").length;
  const other = need.length - failed - quiet;
  const parts = [
    failed ? plural(failed, "failed payment", "failed payments") : "",
    quiet ? plural(quiet, "quiet store", "quiet stores") : "",
    other ? plural(other, "other store", "other stores") : "",
  ].filter(Boolean);
  const needLine = parts.length > 0 ? parts.join(", ") : "Nothing needs you today";

  const spark = (values: number[]) => (values.some((v) => v !== values[0]) ? values : null);
  return [
    { kick: "Paying stores", icon: "storefront", value: String(payingNow.length), line: `${joined} joined this month`, phoneLine: `${joined} joined this month`, spark: spark(payingSpark), sparkLabel: "Paying stores over the last 12 months" },
    { kick: "On trial", icon: "hourglass_top", value: String(trials.length), line: `${plural(endWeek, "trial ends", "trials end")} this week`, phoneLine: `${endWeek} end this week`, spark: spark(trialSpark), sparkLabel: "Trials started over the last 12 months" },
    { kick: "Trial to paid", icon: "conversion_path", value: rate === null ? "—" : `${rate}%`, line: rateLine, phoneLine: ratePhone, spark: spark(rateSpark), sparkLabel: "Trial to paid over the last 12 months" },
    { kick: "Need attention", icon: "error", value: String(need.length), line: needLine, phoneLine: parts[0] ?? needLine, spark: null, sparkLabel: "" },
  ];
}

/** Plan income by South African day, for the chart (lib/dashboard/figures). */
export function incomeInputs(payments: PlanPaymentFact[], now: Date, since: Date): FigureInputs {
  const sales = new Map<string, DayTotal>();
  for (const p of payments) {
    const k = dayKey(p.paidAt);
    const t = sales.get(k) ?? { cents: 0, orders: 0 };
    sales.set(k, { cents: t.cents + p.amountCents, orders: t.orders + 1 });
  }
  return { now, sales, visits: new Map(), storeMadeAt: since };
}

/** The headline: this month on the 12-month chart, else the range's total. */
export function incomeHeadline(s: Series): { cents: number; before: number; vs: string } {
  if (s.range === "12m") {
    const last = s.points.at(-1)?.cents ?? 0;
    const prev = s.points.at(-2);
    return { cents: last, before: prev?.cents ?? 0, vs: prev ? MONTHS_LONG[MONTHS_SHORT.indexOf(prev.label)] : "" };
  }
  return { cents: s.totalCents, before: s.beforeCents, vs: s.range === "7d" ? "the 7 days before" : "the 30 days before" };
}

export async function loadOverview(stores: StoreWithHealth[], range: Range, now = new Date()) {
  const since = new Date(now.getTime() - 400 * DAY);
  const rows = await prisma.planPayment.findMany({ where: { paidAt: { gte: since } }, select: { storeId: true, amountCents: true, paidAt: true } });
  const allFirst = await prisma.planPayment.groupBy({ by: ["storeId"], _min: { paidAt: true } });
  // A store's first payment may be older than the window: keep it for "joined".
  const payments = [...rows, ...allFirst.filter((f) => f._min.paidAt && f._min.paidAt < since).map((f) => ({ storeId: f.storeId, amountCents: 0, paidAt: f._min.paidAt! }))];
  const first = stores.reduce((d, s) => (s.store.createdAt < d ? s.store.createdAt : d), now);
  const input = incomeInputs(rows, now, first);
  return {
    figures: keyFigures(stores, payments, now),
    income: series(input, range),
    incomePhone: series(input, "12m"),
    input,
    needs: needsYou(stores),
  };
}

/** ?range=7d | 30d | 12m; the drawn default is 12 months. */
export function crmRange(param: string | string[] | undefined): Range {
  const v = Array.isArray(param) ? param[0] : param;
  return v === "7d" || v === "30d" ? v : "12m";
}
