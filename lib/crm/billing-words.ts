// The Kgosi CRM's Payments and plans page (Billing): its pure parts, the
// month buckets and the two bar charts as Billing.dc.html draws them (three
// steps above R0 or 0, 28px bars centred in each month, the last month's
// figure over its bar). No server code: safe anywhere.
import { formatRand, getPlan, PLANS, STAFF_SEAT_CENTS } from "@/lib/plans";
import { MONTHS_LONG, MONTHS_SHORT } from "@/lib/dashboard/figures";

const SAST = 2 * 3_600_000;

/** The add-ons Billing lists, with their prices as drawn (approved 18 Dec). */
export const ADD_ONS: ReadonlyArray<{ name: string; price: string }> = [
  { name: "Own domain", price: "R79 a month" },
  { name: "Setup by Kgosi", price: "R1,500 once" },
  { name: "Extra store", price: "R400 a month" },
  { name: "10 more posts", price: "R99" },
  { name: "Extra staff seat", price: `${formatRand(STAFF_SEAT_CENTS)} a month` },
];

export type BillingRange = "6m" | "12m";
export const parseBillingRange = (raw: unknown): BillingRange => ((Array.isArray(raw) ? raw[0] : raw) === "12m" ? "12m" : "6m");

/** "2026-12": a moment's month in South Africa. */
export function monthKey(d: Date): string {
  return new Date(d.getTime() + SAST).toISOString().slice(0, 7);
}

/** The first moment of the month `back` months before now's, in South Africa. */
export function monthsBack(now: Date, back: number): Date {
  const l = new Date(now.getTime() + SAST);
  return new Date(Date.UTC(l.getUTCFullYear(), l.getUTCMonth() - back, 1) - SAST);
}

export interface MonthBucket {
  key: string;
  short: string;
  long: string;
  value: number;
}

/** The last `count` months, oldest first, each summing the items in it. */
export function bucketMonths<T>(items: T[], at: (t: T) => Date, value: (t: T) => number, count: number, now: Date): MonthBucket[] {
  const out: MonthBucket[] = [];
  for (let i = count - 1; i >= 0; i -= 1) {
    const start = monthsBack(now, i);
    const m = new Date(start.getTime() + SAST).getUTCMonth();
    out.push({ key: monthKey(start), short: MONTHS_SHORT[m], long: MONTHS_LONG[m], value: 0 });
  }
  const byKey = new Map(out.map((b) => [b.key, b]));
  for (const t of items) {
    const b = byKey.get(monthKey(at(t)));
    if (b) b.value += value(t);
  }
  return out;
}

/** A step for three grid lines that clears the top: 1, 2 or 5 times a power of ten. */
export function niceStep(max: number, minStep = 1): number {
  const raw = Math.max(max / 3, minStep);
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = raw <= p ? p : raw <= 2 * p ? 2 * p : raw <= 5 * p ? 5 * p : 10 * p;
  return Math.max(step, minStep);
}

/** "R15k", "R2.5k", "R500": a money axis label. */
export function randAxis(cents: number): string {
  const r = cents / 100;
  if (r >= 1000) return `R${Number((r / 1000).toFixed(1))}k`;
  return `R${r}`;
}

export interface BarChart {
  width: number;
  ticks: Array<{ y: number; label: string; base: boolean }>;
  bars: Array<{ d: string; hitX: number; slot: number; mid: number; title: string; label: string }>;
  last: { x: number; y: number; text: string } | null;
}

const TOP = 16;
const BASE = 210;
const LEFT = 40;
const BAR = 28;

/** Billing's bar chart: `width` is 620 (collected) or 400 (failed charges). */
export function drawBillingBars(months: MonthBucket[], width: number, money: boolean): BarChart {
  const right = width - 8;
  const max = Math.max(0, ...months.map((m) => m.value));
  const step = money ? niceStep(max, 100_000) : niceStep(max, 1);
  const top = step * 3;
  const h = BASE - TOP;
  const fmt = (v: number) => (money ? formatRand(v) : String(v));
  const ticks = [3, 2, 1, 0].map((i) => ({ y: BASE - (h / 3) * i, label: money ? randAxis(step * i) : String(step * i), base: i === 0 }));
  const slot = (right - LEFT) / Math.max(1, months.length);
  const bars = months.map((m, i) => {
    const x = LEFT + i * slot + (slot - BAR) / 2;
    const y = BASE - (m.value / top) * h;
    const r = Math.min(4, (BASE - y) / 2);
    const f = (n: number) => n.toFixed(1);
    const d =
      m.value <= 0
        ? ""
        : `M${f(x)},${f(BASE)} L${f(x)},${f(y + r)} Q${f(x)},${f(y)} ${f(x + r)},${f(y)} L${f(x + BAR - r)},${f(y)} Q${f(x + BAR)},${f(y)} ${f(x + BAR)},${f(y + r)} L${f(x + BAR)},${f(BASE)} Z`;
    return { d, hitX: LEFT + i * slot, slot, mid: x + BAR / 2, title: `${m.short} · ${fmt(m.value)}`, label: m.short };
  });
  const lastMonth = months.at(-1);
  const lastBar = bars.at(-1);
  const last = lastMonth && lastBar ? { x: lastBar.mid, y: BASE - (lastMonth.value / top) * h - 8, text: fmt(lastMonth.value) } : null;
  return { width, ticks, bars, last };
}

/** "Or R5,750 a year: 12 months for the price of 10." */
export function yearLine(priceCents: number): string {
  return `Or ${formatRand(priceCents * 10)} a year: 12 months for the price of 10.`;
}

/** What each plan includes, from lib/plans (the Kgosi plan). */
export function planIncludes(id: string): string {
  return getPlan(id).features.join(", ");
}

export { PLANS };

/** "15 Dec", in South African time. */
export function shortDay(d: Date): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg" }).format(d);
}

/** Billing's own address with its range and view. */
export function billingHref(r: BillingRange, table: boolean): string {
  const q = new URLSearchParams({ ...(r === "12m" ? { range: "12m" } : {}), ...(table ? { view: "table" } : {}) }).toString();
  return q ? `/crm/payments?${q}` : "/crm/payments";
}
