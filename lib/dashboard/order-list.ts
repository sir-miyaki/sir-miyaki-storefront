// The store's Orders page (CRM redesign canvas: OwnerOrders, FE-none): the
// filters, each order's tag and next step, the orders-per-day chart and the
// CSV download. Always scoped by the store's id.
import { prisma } from "@/lib/db";
import { csvDate, csvLine } from "@/lib/crm/export";
import { formatRand } from "@/lib/plans";
import { NOT_PAID_AFTER_MS } from "./search";
import { shortDay } from "./order-documents";

export type OrderFilter = "all" | "send" | "sent" | "waiting" | "cancelled";
export const ORDER_FILTERS: OrderFilter[] = ["all", "send", "sent", "waiting", "cancelled"];

/** The statuses each filter shows: "To send" is paid, "Sent" is fulfilled. */
const FILTER_STATUS: Record<Exclude<OrderFilter, "all">, string> = {
  send: "paid",
  sent: "fulfilled",
  waiting: "pending_payment",
  cancelled: "cancelled",
};

export const FILTER_LABEL: Record<OrderFilter, string> = {
  all: "All",
  send: "To send",
  sent: "Sent",
  waiting: "Waiting for payment",
  cancelled: "Cancelled",
};

/** ?show=send | sent | waiting | cancelled (all when missing or anything else). */
export function filterOf(param: string | string[] | undefined): OrderFilter {
  const v = Array.isArray(param) ? param[0] : param;
  return ORDER_FILTERS.find((f) => f === v) ?? "all";
}

export const LIST_TAKE = 200;

export async function orderList(storeId: string, filter: OrderFilter) {
  const where = filter === "all" ? { storeId } : { storeId, status: FILTER_STATUS[filter] };
  return prisma.storeOrder.findMany({
    where,
    orderBy: { createdAt: "desc" },
    take: LIST_TAKE,
    select: { id: true, reference: true, createdAt: true, name: true, email: true, totalCents: true, status: true },
  });
}

export async function filterCounts(storeId: string): Promise<Record<OrderFilter, number>> {
  const groups = await prisma.storeOrder.groupBy({ by: ["status"], where: { storeId }, _count: { _all: true } });
  const of = (s: string) => groups.find((g) => g.status === s)?._count._all ?? 0;
  return {
    all: groups.reduce((n, g) => n + g._count._all, 0),
    send: of("paid"),
    sent: of("fulfilled"),
    waiting: of("pending_payment"),
    cancelled: of("cancelled"),
  };
}

export type TagTone = "paid" | "sent" | "waiting" | "cancelled" | "danger";
export interface OrderTag {
  label: string;
  icon: "payments" | "local_shipping" | "schedule" | "block" | "error";
  tone: TagTone;
}

/** The tags OwnerOrders and FI-order draw. "Payment failed" and "Not paid"
 *  (an order unpaid after 48 hours, approved 28 Dec) aren't drawn here; they
 *  take the search page's approved words (TH-overview-search-tags). */
export function orderTag(status: string, createdAt: Date, now = new Date()): OrderTag {
  switch (status) {
    case "paid":
      return { label: "Paid", icon: "payments", tone: "paid" };
    case "fulfilled":
      return { label: "Fulfilled", icon: "local_shipping", tone: "sent" };
    case "pending_payment":
      if (now.getTime() - createdAt.getTime() >= NOT_PAID_AFTER_MS) return { label: "Not paid", icon: "schedule", tone: "waiting" };
      return { label: "Waiting for payment", icon: "schedule", tone: "waiting" };
    case "failed":
      return { label: "Payment failed", icon: "error", tone: "danger" };
    default:
      return { label: "Cancelled", icon: "block", tone: "cancelled" };
  }
}

// ----------------------------------------------------------------- chart --

export type OrderRange = "7d" | "30d" | "12m";
export type OrderView = "chart" | "table";

export function orderRangeOf(param: string | string[] | undefined): OrderRange {
  const v = Array.isArray(param) ? param[0] : param;
  return v === "7d" || v === "12m" ? v : "30d";
}
export function orderViewOf(param: string | string[] | undefined): OrderView {
  return (Array.isArray(param) ? param[0] : param) === "table" ? "table" : "chart";
}

export const RANGE_LABEL: Record<OrderRange, string> = { "7d": "7 days", "30d": "30 days", "12m": "12 months" };
const RANGE_KICK: Record<OrderRange, string> = { "7d": "Orders per day · last 7 days", "30d": "Orders per day · last 30 days", "12m": "Orders per month · last 12 months" };
export const rangeKick = (r: OrderRange) => RANGE_KICK[r];

const SA_MS = 2 * 3_600_000;
const DAY_MS = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A South African day number (days since 1970 in SA time). */
const saDay = (d: Date) => Math.floor((d.getTime() + SA_MS) / DAY_MS);
const saMonth = (d: Date) => {
  const t = new Date(d.getTime() + SA_MS);
  return t.getUTCFullYear() * 12 + t.getUTCMonth();
};

export interface Bucket {
  /** The axis label: "17 Dec", or "Dec" by month. */
  label: string;
  count: number;
  cents: number;
}

/** Paid orders (paid, then maybe sent) per day or month, oldest first,
 *  counted by when they were placed. */
export function buckets(orders: { createdAt: Date; totalCents: number }[], range: OrderRange, now = new Date()): Bucket[] {
  if (range === "12m") {
    const end = saMonth(now);
    const out: Bucket[] = Array.from({ length: 12 }, (_, i) => ({ label: MONTHS[(end - 11 + i) % 12], count: 0, cents: 0 }));
    for (const o of orders) {
      const i = saMonth(o.createdAt) - (end - 11);
      if (i >= 0 && i < 12) {
        out[i].count++;
        out[i].cents += o.totalCents;
      }
    }
    return out;
  }
  const n = range === "7d" ? 7 : 30;
  const end = saDay(now);
  const out: Bucket[] = Array.from({ length: n }, (_, i) => ({ label: shortDay(new Date((end - n + 1 + i) * DAY_MS)), count: 0, cents: 0 }));
  for (const o of orders) {
    const i = saDay(o.createdAt) - (end - n + 1);
    if (i >= 0 && i < n) {
      out[i].count++;
      out[i].cents += o.totalCents;
    }
  }
  return out;
}

/** The orders the chart counts: from the start of the longest range. */
export async function chartOrders(storeId: string, now = new Date()) {
  const from = new Date(now.getTime() - 366 * DAY_MS);
  return prisma.storeOrder.findMany({
    where: { storeId, status: { in: ["paid", "fulfilled"] }, createdAt: { gte: from } },
    select: { createdAt: true, totalCents: true },
    take: 20_000,
  });
}

export function countWords(n: number): string {
  return `${n} ${n === 1 ? "order" : "orders"}`;
}
export function salesWords(cents: number): string {
  return `${formatRand(cents)} in sales`;
}

/** The bar chart, in OwnerOrders' 1080 x 200 box. */
export const BOX = { width: 1080, height: 200, left: 40, right: 1072, top: 16, base: 170, labelY: 192 } as const;

export interface BarDrawing {
  ticks: { y: number; label: string; base: boolean }[];
  bars: { path: string; title: string; hit: { x: number; width: number } }[];
  labels: { x: number; text: string }[];
}

const f1 = (n: number) => n.toFixed(1);

export function drawBars(points: Bucket[], range: OrderRange): BarDrawing {
  const n = points.length;
  const max = Math.max(0, ...points.map((p) => p.count));
  // Three steps above the base, as drawn (2 orders on the busiest day: 1, 2, 3).
  const step = Math.max(1, Math.ceil(max / 2));
  const top = step * 3;
  const h = BOX.base - BOX.top;
  const slot = (BOX.right - BOX.left) / n;
  // 30 slots of 34.4 hold bars 21.4 wide, 6.5 in from each side.
  const inset = slot * (6.5 / 34.4);
  const ticks = [3, 2, 1, 0].map((k) => ({ y: BOX.base - (k / 3) * h, label: String(step * k), base: k === 0 }));
  const bars = points.map((p, i) => {
    const x0 = BOX.left + i * slot;
    const a = x0 + inset;
    const b = x0 + slot - inset;
    const y = BOX.base - (p.count / top) * h;
    const r = Math.min(4, BOX.base - y);
    const path =
      p.count === 0
        ? ""
        : `M${f1(a)},${f1(BOX.base)} L${f1(a)},${f1(y + r)} Q${f1(a)},${f1(y)} ${f1(a + r)},${f1(y)} L${f1(b - r)},${f1(y)} Q${f1(b)},${f1(y)} ${f1(b)},${f1(y + r)} L${f1(b)},${f1(BOX.base)} Z`;
    return { path, title: `${p.label} · ${p.count}`, hit: { x: x0, width: slot } };
  });
  // A label every week (18 Nov, 25 Nov, ... and the last day), every day of
  // a week, every month of a year.
  const every = range === "30d" ? 7 : 1;
  const labels = points
    .map((p, i) => ({ i, text: p.label }))
    .filter(({ i }) => i % every === 0 || (range === "30d" && i === n - 1))
    .filter(({ i }) => !(range === "30d" && i === n - 2))
    .map(({ i, text }) => ({ x: BOX.left + i * slot + slot / 2, text }));
  return { ticks, bars, labels };
}

export function chartAria(points: Bucket[], range: OrderRange): string {
  const total = points.reduce((s, p) => s + p.count, 0);
  if (range === "12m") return `Orders each month for 12 months, ${total} in total`;
  return `Orders each day for ${range === "7d" ? 7 : 30} days, ${total} in total`;
}

// ------------------------------------------------------------------- CSV --

const STATUS_WORDS: Record<string, string> = {
  pending_payment: "Waiting for payment",
  paid: "Paid",
  fulfilled: "Fulfilled",
  failed: "Payment failed",
  cancelled: "Cancelled",
};

/** Export CSV: every order of the store, newest first, with the same
 *  safeguards as the CRM's download (formula cells get an apostrophe). */
export async function ordersCsv(storeId: string): Promise<string> {
  const rows = await prisma.storeOrder.findMany({
    where: { storeId },
    orderBy: { createdAt: "desc" },
    take: 10_000,
    select: { reference: true, createdAt: true, name: true, email: true, phone: true, totalCents: true, status: true, paidAt: true },
  });
  const lines = [
    csvLine(["Order", "Date", "Name", "Email", "Phone", "Total (R)", "Status", "Paid on"]),
    ...rows.map((r) =>
      csvLine([r.reference, csvDate(r.createdAt), r.name, r.email, r.phone, (r.totalCents / 100).toFixed(2), STATUS_WORDS[r.status] ?? r.status, csvDate(r.paidAt)]),
    ),
  ];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}

export function ordersCsvName(slug: string, now = new Date()): string {
  return `${slug}-orders-${csvDate(now)}.csv`;
}
