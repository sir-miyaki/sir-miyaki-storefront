// Store visits (build plan step 14; FO-visits, FO-visits-none, phone and
// computer): this month's visits day by day against the same days of last
// month, where they came from, and the most viewed products. Visits are
// counted in lib/visits.ts (with the visitor's OK; no IP address or browser
// kept); this reads the daily totals for one store only.
import { prisma } from "@/lib/db";
import { formatRand } from "@/lib/plans";
import { visitDay, VISIT_SOURCES, type VisitSource } from "@/lib/visits";
import { MONTHS_LONG, MONTHS_SHORT, change, dayKey, type Change } from "./figures";

export const SOURCE_LABEL: Record<VisitSource, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  direct: "Typed in or saved",
  facebook: "Facebook",
  google: "Google",
  // Not drawn: any other site. Plain stand-in, shown only when it has visits.
  other: "Other sites",
};
/** The sources a shared link comes from (Share store's WhatsApp, Instagram and Facebook). */
export const SHARED_SOURCES: VisitSource[] = ["whatsapp", "instagram", "facebook"];
/** Products listed under Most viewed products. */
export const TOP_PRODUCTS = 5;

export interface DayCount {
  key: string;
  day: number;
  label: string;
  count: number;
}
export interface Bar {
  key: string;
  label: string;
  detail: string;
  count: number;
  /** The bar's width, in whole percent. */
  width: number;
}
export interface VisitsPage {
  /** False until the store's first counted visit (FO-visits-none). */
  any: boolean;
  monthName: string;
  lastMonthName: string;
  days: DayCount[];
  total: number;
  change: Change | null;
  same: boolean;
  sources: Bar[];
  shared: number;
  products: Bar[];
  productViews: number;
}

const count = (n: number) => n.toLocaleString("en-ZA").replace(/\u00a0/g, ",").replace(/\s/g, ",");
export { count as visitCount };

const utcDate = (key: string) => new Date(`${key}T00:00:00Z`);

export async function visitsPage(storeId: string, now = new Date()): Promise<VisitsPage> {
  const today = dayKey(now);
  const y = Number(today.slice(0, 4));
  const m = Number(today.slice(5, 7)) - 1;
  const dayOfMonth = Number(today.slice(8, 10));
  const monthStart = utcDate(today.slice(0, 7) + "-01");
  const todayDate = visitDay(now);
  const lastStart = new Date(Date.UTC(y, m - 1, 1));
  // The same days of last month (1 to 17 November against 1 to 17 December);
  // a shorter month stops at its own last day.
  const lastEnd = new Date(Math.min(Date.UTC(y, m - 1, dayOfMonth), Date.UTC(y, m, 0)));

  const [any, rows, before, sources, views] = await Promise.all([
    prisma.storeVisitDay.findFirst({ where: { storeId, count: { gt: 0 } }, select: { day: true } }),
    prisma.storeVisitDay.findMany({ where: { storeId, day: { gte: monthStart, lte: todayDate } }, select: { day: true, count: true } }),
    prisma.storeVisitDay.aggregate({ where: { storeId, day: { gte: lastStart, lte: lastEnd } }, _sum: { count: true } }),
    prisma.storeVisitSource.groupBy({ by: ["source"], where: { storeId, day: { gte: monthStart, lte: todayDate } }, _sum: { count: true } }),
    prisma.storeProductViewDay.groupBy({ by: ["productId"], where: { storeId, day: { gte: monthStart, lte: todayDate } }, _sum: { count: true } }),
  ]);

  const byDay = new Map(rows.map((r) => [r.day.toISOString().slice(0, 10), r.count]));
  const days: DayCount[] = [];
  for (let d = 1; d <= dayOfMonth; d++) {
    const key = `${today.slice(0, 7)}-${String(d).padStart(2, "0")}`;
    days.push({ key, day: d, label: `${d} ${MONTHS_SHORT[m]}`, count: byDay.get(key) ?? 0 });
  }
  const total = days.reduce((s, d) => s + d.count, 0);
  const prior = before._sum.count ?? 0;

  const sourceCounts = VISIT_SOURCES.map((s) => ({ source: s, count: sources.find((r) => r.source === s)?._sum.count ?? 0 })).filter((s) => s.count > 0);
  const sourceTotal = sourceCounts.reduce((s, r) => s + r.count, 0);
  const sourceBars: Bar[] = sourceCounts
    .sort((a, b) => b.count - a.count)
    .map((s) => {
      const pct = Math.round((s.count / sourceTotal) * 100);
      return { key: s.source, label: SOURCE_LABEL[s.source], detail: `${pct}%`, count: s.count, width: pct };
    });
  const shared = sourceCounts.filter((s) => SHARED_SOURCES.includes(s.source)).reduce((n, s) => n + s.count, 0);

  const viewed = views.map((v) => ({ id: v.productId, count: v._sum.count ?? 0 })).sort((a, b) => b.count - a.count);
  const productViews = viewed.reduce((s, v) => s + v.count, 0);
  const top = viewed.slice(0, TOP_PRODUCTS);
  const names = top.length
    ? await prisma.storeProduct.findMany({ where: { storeId, id: { in: top.map((t) => t.id) } }, select: { id: true, name: true, priceCents: true } })
    : [];
  const most = top[0]?.count ?? 0;
  const products: Bar[] = top.flatMap((t) => {
    const p = names.find((n) => n.id === t.id);
    if (!p) return [];
    return [{ key: p.id, label: p.name, detail: formatRand(p.priceCents), count: t.count, width: Math.round((t.count / most) * 100) }];
  });

  return {
    any: Boolean(any),
    monthName: MONTHS_LONG[m],
    lastMonthName: MONTHS_LONG[(m + 11) % 12],
    days,
    total,
    change: change(total, prior),
    same: prior > 0 && prior === total,
    sources: sourceBars,
    shared,
    products,
    productViews,
  };
}

/** "Store visits · 1 to 17 December" (on the 1st: "Store visits · 1 December"). */
export function visitsKick(p: Pick<VisitsPage, "days" | "monthName">): string {
  const last = p.days.length;
  return last > 1 ? `Store visits · 1 to ${last} ${p.monthName}` : `Store visits · 1 ${p.monthName}`;
}

/** "18% on November", "Same as November", or null with nothing to compare (not drawn). */
export function changeTag(p: Pick<VisitsPage, "change" | "same" | "lastMonthName">): { text: string; icon: "arrow_upward" | "arrow_downward" | null } | null {
  if (p.change) return { text: `${p.change.percent}% on ${p.lastMonthName}`, icon: p.change.up ? "arrow_upward" : "arrow_downward" };
  if (p.same) return { text: `Same as ${p.lastMonthName}`, icon: null };
  return null;
}

// ------------------------------------------------------------- the chart --

export interface ChartBox {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  base: number;
  labelY: number;
}
/** FO-visits: 1080 × 260; FO-visits-p: 318 × 170. */
export const DESK_BOX: ChartBox = { width: 1080, height: 260, left: 52, right: 1064, top: 16, base: 230, labelY: 252 };
export const PHONE_BOX: ChartBox = { width: 318, height: 170, left: 52, right: 302, top: 16, base: 140, labelY: 162 };

export interface ChartDrawing {
  ticks: { y: number; label: string; base: boolean }[];
  points: { x: number; y: number; title: string }[];
  line: string;
  area: string;
  step: number;
  last: { x: number; y: number; label: string };
  labels: { x: number; text: string; anchor: "start" | "middle" | "end" }[];
}

/** One decimal, a half going to the even digit, as the drawings' numbers are written (115.25 → 115.2). */
function f(n: number): string {
  const s = n * 10;
  const low = Math.floor(s);
  const d = s - low;
  const r = Math.abs(d - 0.5) < 1e-9 ? (low % 2 === 0 ? low : low + 1) : Math.round(s);
  return (r / 10).toFixed(1);
}

/** The top of the scale: five steps of 1, 2, 2.5 or 5 times a power of ten (206 → 250). */
export function scaleTop(max: number): { top: number; step: number } {
  if (max <= 0) return { top: 5, step: 1 };
  const raw = max / 5;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * pow).find((s) => s >= raw) ?? 10 * pow;
  const nice = Number.isInteger(step) ? step : Math.ceil(step);
  return { top: Math.ceil(max / nice) * nice, step: nice };
}

/** The line as FO-visits draws it: a smooth curve that stays flat at each
 *  peak and dip, filled below; a dot and the figure on today; the 1st, every
 *  7th day and today under it. */
export function drawVisits(days: DayCount[], box: ChartBox): ChartDrawing {
  const max = Math.max(0, ...days.map((d) => d.count));
  const { top, step: tickStep } = scaleTop(max);
  const h = box.base - box.top;
  const yOf = (v: number) => box.base - (v / top) * h;
  const ticks: ChartDrawing["ticks"] = [];
  for (let v = top; v >= 0; v -= tickStep) ticks.push({ y: yOf(v), label: count(v), base: v === 0 });
  const n = days.length;
  const step = n > 1 ? (box.right - box.left) / (n - 1) : box.right - box.left;
  // One day alone sits at the right, where today always is (not drawn).
  const xOf = (i: number) => (n > 1 ? box.left + i * step : box.right);
  const points = days.map((d, i) => ({ x: xOf(i), y: yOf(d.count), title: `${d.label} · ${count(d.count)}` }));
  const ys = points.map((p) => p.y);
  const slope = (i: number) => {
    if (n < 2) return 0;
    if (i === 0) return ys[1] - ys[0];
    if (i === n - 1) return ys[n - 1] - ys[n - 2];
    const a = ys[i] - ys[i - 1];
    const b = ys[i + 1] - ys[i];
    if (a * b <= 0) return 0; // a peak or a dip stays flat
    return (ys[i + 1] - ys[i - 1]) / 2;
  };
  let line = `M${f(points[0].x)},${f(points[0].y)}`;
  for (let i = 0; i < n - 1; i++) {
    const p = points[i];
    const q = points[i + 1];
    line += ` C${f(p.x + step / 3)},${f(p.y + slope(i) / 3)} ${f(q.x - step / 3)},${f(q.y - slope(i + 1) / 3)} ${f(q.x)},${f(q.y)}`;
  }
  const lastP = points[n - 1];
  const area = `${line} L${f(lastP.x)},${f(box.base)} L${f(points[0].x)},${f(box.base)} Z`;
  const labels: ChartDrawing["labels"] = [];
  if (n > 1) labels.push({ x: points[0].x, text: days[0].label, anchor: "start" });
  // Every 7th day after the 1st, unless it would crowd today's label.
  for (let i = 7; i < n - 1; i += 7) if (n - 1 - i >= 2) labels.push({ x: points[i].x, text: days[i].label, anchor: "middle" });
  labels.push({ x: lastP.x, text: days[n - 1].label, anchor: "end" });
  return { ticks, points, line, area, step, last: { x: lastP.x, y: lastP.y, label: count(days[n - 1].count) }, labels };
}

export { f as chartNumber };
