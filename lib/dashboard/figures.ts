// The Overview with figures (build plan step 3; designs TH-overview and its
// phone, Beauty and fallback versions, TH-overview-7d, -12m, -table, -first,
// -down, -nosales, -allclear and -allkinds). Pure: the page reads the database
// (lib/dashboard/figures-data.ts) and passes the day totals in.
//
// Every figure is real: sales are the totals of paid orders (paid or
// fulfilled), by the day they were paid in South Africa; visits come from
// lib/visits.ts. The chart's headline is the sum of its points.
import { formatRand } from "@/lib/plans";

const DAY_MS = 86_400_000;
const SA_OFFSET_MS = 2 * 3_600_000; // South Africa is UTC+2 all year.
export const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export type Range = "7d" | "30d" | "12m";
export type View = "chart" | "table";

/** ?range=7d | 30d | 12m (30 days when missing or anything else). */
export function rangeOf(param: string | string[] | undefined): Range {
  const v = Array.isArray(param) ? param[0] : param;
  return v === "7d" || v === "12m" ? v : "30d";
}
/** ?view=table, or the chart. */
export function viewOf(param: string | string[] | undefined): View {
  return (Array.isArray(param) ? param[0] : param) === "table" ? "table" : "chart";
}

/** "2026-12-17": the South African date of a moment. */
export function dayKey(at: Date): string {
  return new Date(at.getTime() + SA_OFFSET_MS).toISOString().slice(0, 10);
}
/** The South African date `n` days before `key`. */
export function shiftDay(key: string, n: number): string {
  return new Date(Date.parse(`${key}T00:00:00Z`) - n * DAY_MS).toISOString().slice(0, 10);
}
const monthOf = (key: string) => key.slice(0, 7);
function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 - n, 1));
  return d.toISOString().slice(0, 7);
}
const monthIndex = (month: string) => Number(month.slice(5, 7)) - 1;
/** "18 Nov" */
export const dayLabel = (key: string) => `${Number(key.slice(8, 10))} ${MONTHS_SHORT[monthIndex(key)]}`;
/** "Jan 2026" */
const monthTitle = (month: string) => `${MONTHS_SHORT[monthIndex(month)]} ${month.slice(0, 4)}`;

export interface DayTotal {
  cents: number;
  orders: number;
}
export interface FigureInputs {
  now: Date;
  /** Paid orders by South African day ("2026-12-17"). */
  sales: Map<string, DayTotal>;
  /** Visits by South African day. */
  visits: Map<string, number>;
  /** When the store was made. */
  storeMadeAt: Date;
}

export interface Point {
  /** The axis label: "18 Nov" or "Jan". */
  label: string;
  /** The hover title's first part: "18 Nov" or "Jan 2026". */
  title: string;
  cents: number;
  orders: number;
}

export interface Series {
  range: Range;
  points: Point[];
  /** The sum of the points. */
  totalCents: number;
  /** The same length of time just before, for the comparison. */
  beforeCents: number;
}

function days(sales: Map<string, DayTotal>, today: string, n: number): Point[] {
  const out: Point[] = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    const key = shiftDay(today, i);
    const t = sales.get(key);
    out.push({ label: dayLabel(key), title: dayLabel(key), cents: t?.cents ?? 0, orders: t?.orders ?? 0 });
  }
  return out;
}

function sumDays(map: Map<string, DayTotal>, from: string, to: string): DayTotal {
  let cents = 0;
  let orders = 0;
  for (const [k, v] of map) {
    if (k >= from && k <= to) {
      cents += v.cents;
      orders += v.orders;
    }
  }
  return { cents, orders };
}

function sumVisits(map: Map<string, number>, from: string, to: string): number {
  let n = 0;
  for (const [k, v] of map) if (k >= from && k <= to) n += v;
  return n;
}

/** The last 12 months, this one last, each the sum of its days. */
function months<T>(today: string, total: (from: string, to: string) => T): { month: string; value: T }[] {
  const now = monthOf(today);
  const out: { month: string; value: T }[] = [];
  for (let i = 11; i >= 0; i -= 1) {
    const month = shiftMonth(now, i);
    out.push({ month, value: total(`${month}-01`, `${month}-31`) });
  }
  return out;
}

export function series(input: FigureInputs, range: Range): Series {
  const today = dayKey(input.now);
  if (range === "12m") {
    const points = months(today, (a, b) => sumDays(input.sales, a, b)).map(({ month, value }) => ({ label: MONTHS_SHORT[monthIndex(month)], title: monthTitle(month), ...value }));
    return { range, points, totalCents: points.reduce((s, p) => s + p.cents, 0), beforeCents: 0 };
  }
  const n = range === "7d" ? 7 : 30;
  const points = days(input.sales, today, n);
  const before = sumDays(input.sales, shiftDay(today, 2 * n - 1), shiftDay(today, n)).cents;
  return { range, points, totalCents: points.reduce((s, p) => s + p.cents, 0), beforeCents: before };
}

/** A store in its first 30 days (TH-overview-first). */
export function firstMonth(input: FigureInputs): boolean {
  return input.now.getTime() - input.storeMadeAt.getTime() < 30 * DAY_MS;
}

export interface Change {
  up: boolean;
  percent: number;
}
/** Up or down on the time before, in whole percent, or none when nothing to compare. */
export function change(now: number, before: number): Change | null {
  if (before <= 0 || now === before) return null;
  return { up: now > before, percent: Math.round((Math.abs(now - before) / before) * 100) };
}

/** The chart's headline line beside the total (TH-overview, -7d, -12m, -first, -down). */
export function headlineNote(s: Series, input: FigureInputs): { kind: "change"; change: Change; text: string } | { kind: "text"; text: string; phone: string } | null {
  if (s.range === "12m") return { kind: "text", text: `${MONTHS_LONG[monthIndex(dayKey(input.now))]} so far`, phone: "" };
  if (s.totalCents === 0) return null;
  const c = change(s.totalCents, s.beforeCents);
  if (c) return { kind: "change", change: c, text: `${c.percent}% on the ${s.range === "7d" ? "7" : "30"} days before` };
  if (s.range === "30d" && s.beforeCents === 0 && firstMonth(input)) return { kind: "text", text: "Your first month, so there’s nothing to compare yet", phone: "First month" };
  return null;
}

// ------------------------------------------------------------- the tiles --

export interface Tile {
  key: "sales" | "orders" | "visits" | "attention";
  kick: string;
  phoneKick: string;
  icon: "payments" | "receipt_long" | "visibility" | "error";
  value: string;
  line: string;
  phoneLine: string;
  /** 12 monthly values for the sparkline, or none. */
  spark: number[] | null;
  sparkLabel: string;
}

export interface Tiles {
  sales: Tile;
  orders: Tile;
  visits: Tile;
}

const count = (n: number) => n.toLocaleString("en-ZA").replace(/\u00a0/g, ",").replace(/\s/g, ",");

export function tiles(input: FigureInputs): Tiles {
  const today = dayKey(input.now);
  const month = monthOf(today);
  const monthStart = `${month}-01`;
  const mi = monthIndex(month);
  const lastMonth = shiftMonth(month, 1);
  const lastName = MONTHS_LONG[monthIndex(lastMonth)];
  const lastShort = MONTHS_SHORT[monthIndex(lastMonth)];
  const thisMonth = sumDays(input.sales, monthStart, today);
  const thisWeek = sumDays(input.sales, shiftDay(today, 6), today);
  const earlier = [...input.sales].some(([k, v]) => k < monthStart && v.orders > 0);
  // Sparklines show once there's a past to draw: not in the first month, and
  // not in a month with no sales yet (TH-overview-first, TH-overview-nosales).
  const sparks = !firstMonth(input) && thisMonth.orders > 0 && earlier;
  const salesSpark = months(today, (a, b) => sumDays(input.sales, a, b).cents);
  const ordersSpark = months(today, (a, b) => sumDays(input.sales, a, b).orders);
  const visitsSpark = months(today, (a, b) => sumVisits(input.visits, a, b));

  const visitsNow = sumVisits(input.visits, monthStart, today);
  // The same days of last month: 1 December to 17 December against 1 to 17 November.
  const dayOfMonth = Number(today.slice(8, 10));
  const visitsBefore = sumVisits(input.visits, `${lastMonth}-01`, `${lastMonth}-${String(dayOfMonth).padStart(2, "0")}`);
  const vc = change(visitsNow, visitsBefore);
  let visitsLine: string;
  let visitsPhone: string;
  if (visitsNow === 0) {
    visitsLine = "Visits show here once shoppers open your store";
    visitsPhone = "Counted from today";
  } else if (vc) {
    visitsLine = `${vc.up ? "Up" : "Down"} ${vc.percent}% on ${lastName}`;
    visitsPhone = `${vc.up ? "Up" : "Down"} ${vc.percent}% on ${lastShort}`;
  } else if (visitsBefore === 0) {
    visitsLine = "First month, nothing to compare yet";
    visitsPhone = "First month";
  } else {
    visitsLine = `Same as ${lastName}`;
    visitsPhone = `Same as ${lastShort}`;
  }

  return {
    sales: {
      key: "sales",
      kick: `Sales in ${MONTHS_LONG[mi]}`,
      phoneKick: `Sales in ${MONTHS_SHORT[mi]}`,
      icon: "payments",
      value: formatRand(thisMonth.cents),
      line: thisMonth.cents > 0 ? "You keep all of it" : "No sales yet this month",
      phoneLine: thisMonth.cents > 0 ? "You keep all of it" : "No sales yet this month",
      spark: sparks ? salesSpark.map((m) => m.value) : null,
      sparkLabel: `Sales in ${MONTHS_LONG[mi]} over the last 12 months`,
    },
    orders: {
      key: "orders",
      kick: "Orders",
      phoneKick: "Orders",
      icon: "receipt_long",
      value: count(thisMonth.orders),
      line: thisMonth.orders > 0 ? `${count(thisWeek.orders)} this week` : "None yet",
      phoneLine: thisMonth.orders > 0 ? `${count(thisWeek.orders)} this week` : "None yet",
      spark: sparks ? ordersSpark.map((m) => m.value) : null,
      sparkLabel: "Orders over the last 12 months",
    },
    visits: {
      key: "visits",
      kick: "Store visits",
      phoneKick: "Store visits",
      icon: "visibility",
      value: count(visitsNow),
      line: visitsLine,
      phoneLine: visitsPhone,
      spark: sparks ? visitsSpark.map((m) => m.value) : null,
      sparkLabel: "Store visits over the last 12 months",
    },
  };
}

// ----------------------------------------------------- needs you today --

export type NeedKind = "send" | "link" | "products" | "waiting" | "low" | "trial";
export type NeedTag = "paid" | "attention" | "trial" | "waiting" | "low";

export interface Need {
  kind: NeedKind;
  icon: "local_shipping" | "link" | "inventory_2" | "schedule" | "inventory" | "event";
  title: string;
  body: string;
  phoneBody: string;
  tag: NeedTag;
  action: string;
  href: string;
  /** How many things this row counts for in "Need attention". */
  weight: number;
  /** Its part of the tile's line: "2 orders to send". */
  short: string;
}

export interface NeedFacts {
  slug: string;
  /** Paid orders not yet sent: how many, and the two newest references. */
  toSend: { count: number; refs: string[] };
  paymentsLinked: boolean;
  products: number;
  /** Orders waiting for payment: reference and payment company. */
  waiting: { reference: string; provider: string }[];
  /** Products running low: id, name and stock. */
  low: { id: string; name: string; stock: number }[];
  /** A free trial that ends soon, with what the card is charged and when. */
  trial: { endsAt: Date; amountCents: number } | null;
  now: Date;
}

export const LOW_STOCK = 3;
export const TRIAL_NOTICE_DAYS = 3;

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

/** "#A", "#A and #B", or "#A, #B and 3 more" for `count` orders. */
function refsLine(refs: string[], count = refs.length): string {
  if (count === 1) return refs[0];
  if (count === 2) return `${refs[0]} and ${refs[1]}`;
  return `${refs[0]}, ${refs[1]} and ${count - 2} more`;
}

const providerName = (p: string) => (p === "paystack" ? "Paystack" : "PayFast");

/** "31 December", in South Africa's time. */
function dayMonth(d: Date): string {
  const key = dayKey(d);
  return `${Number(key.slice(8, 10))} ${MONTHS_LONG[monthIndex(key)]}`;
}

/** The rows of "Needs you today", in the order TH-overview-allkinds draws them. */
export function needs(f: NeedFacts): Need[] {
  const base = `/dashboard/${f.slug}`;
  const out: Need[] = [];
  if (f.toSend.count > 0) {
    const n = f.toSend.count;
    const are = n === 1 ? "is" : "are";
    out.push({
      kind: "send",
      icon: "local_shipping",
      title: `Send ${n} paid ${plural(n, "order", "orders")}`,
      body: `${refsLine(f.toSend.refs, n)} ${are} paid and waiting to be sent.`,
      phoneBody: `${refsLine(f.toSend.refs, n)} ${are} paid and waiting.`,
      tag: "paid",
      action: "Open orders",
      href: `${base}/orders`,
      weight: n,
      short: `${n} ${plural(n, "order", "orders")} to send`,
    });
  }
  if (!f.paymentsLinked) {
    out.push({
      kind: "link",
      icon: "link",
      title: "Link PayFast",
      body: "Shoppers can't pay you until PayFast is linked.",
      phoneBody: "Shoppers can't pay you until PayFast is linked.",
      tag: "attention",
      action: "Link PayFast",
      href: `${base}/settings`,
      weight: 1,
      short: "PayFast not linked",
    });
  }
  if (f.products === 0) {
    out.push({
      kind: "products",
      icon: "inventory_2",
      title: "Add your first products",
      body: "Your store has no products yet.",
      phoneBody: "Your store has no products yet.",
      tag: "trial",
      action: "Add product",
      href: `${base}/products/new`,
      // The drawings count it in no figure (TH-overview: 3 = 2 orders and PayFast).
      weight: 0,
      short: "no products yet",
    });
  }
  for (const w of f.waiting) {
    const company = providerName(w.provider);
    out.push({
      kind: "waiting",
      icon: "schedule",
      title: `Order ${w.reference} is waiting for payment`,
      body: `${company} hasn’t confirmed this payment yet. Don’t send it until it shows as paid.`,
      phoneBody: `${company} hasn’t confirmed this payment yet. Don’t send it until it shows as paid.`,
      tag: "waiting",
      action: "Open order",
      href: `${base}/orders/${encodeURIComponent(w.reference)}`,
      weight: 1,
      short: `order ${w.reference} waiting for payment`,
    });
  }
  for (const p of f.low) {
    out.push({
      kind: "low",
      icon: "inventory",
      title: `${p.name} is running low`,
      body: `${p.stock} left. Add more stock so shoppers can keep buying it.`,
      phoneBody: `${p.stock} left. Add more stock so shoppers can keep buying it.`,
      tag: "low",
      action: "Edit product",
      href: `${base}/products/${encodeURIComponent(p.id)}`,
      weight: 1,
      short: `${p.name} running low`,
    });
  }
  if (f.trial) {
    const left = Math.max(0, Math.ceil((dayStart(f.trial.endsAt) - dayStart(f.now)) / DAY_MS));
    out.push({
      kind: "trial",
      icon: "event",
      title: left === 0 ? "Your free trial ends today" : `Your free trial ends in ${left} ${plural(left, "day", "days")}`,
      body: trialBody(f.trial.amountCents, f.trial.endsAt, left),
      phoneBody: trialBody(f.trial.amountCents, f.trial.endsAt, left),
      tag: "trial",
      action: "See plan",
      href: `${base}/settings/plan`,
      weight: 1,
      short: "free trial ending",
    });
  }
  return out;
}

/** The trial row's line; on the last day, the words approved on 28 Dec. */
function trialBody(cents: number, endsAt: Date, left: number): string {
  if (left === 0) return `Your card is charged ${formatRand(cents)} tomorrow unless you cancel today.`;
  return `Your card is charged ${formatRand(cents)} on ${dayMonth(endsAt)} unless you cancel before then.`;
}

const dayStart = (d: Date) => Date.parse(`${dayKey(d)}T00:00:00Z`);

/** Whether a trial's end is close enough for its row. */
export function trialEndsSoon(endsAt: Date, now: Date): boolean {
  const left = (dayStart(endsAt) - dayStart(now)) / DAY_MS;
  return left >= 0 && left <= TRIAL_NOTICE_DAYS;
}

/** The "Need attention" tile (TH-overview: "2 orders to send, PayFast not
 *  linked"; TH-overview-allkinds: "2 orders to send, and 4 more things";
 *  TH-overview-allclear: "Nothing needs you today"). */
export function attentionTile(rows: Need[]): Tile {
  const total = rows.reduce((s, r) => s + r.weight, 0);
  const counted = rows.filter((r) => r.weight > 0);
  const send = counted.find((r) => r.kind === "send");
  const rest = counted.filter((r) => r.kind !== "send");
  const restCount = rest.reduce((s, r) => s + r.weight, 0);
  let line: string;
  let phone: string;
  if (total === 0) {
    line = "Nothing needs you today";
    phone = "Nothing needs you";
  } else if (send) {
    line = restCount === 0 ? send.short : restCount === 1 ? `${send.short}, ${rest[0].short}` : `${send.short}, and ${restCount} more things`;
    phone = send.short;
  } else {
    // No order waits (wording approved 28 Dec, second batch): "Nothing to
    // send, and 1 more thing" / "Nothing to send, and 2 more things".
    line = `Nothing to send, and ${restCount} more ${plural(restCount, "thing", "things")}`;
    phone = "Nothing to send";
  }
  return {
    key: "attention",
    kick: "Need attention",
    phoneKick: "Need attention",
    icon: "error",
    value: count(total),
    line,
    phoneLine: phone,
    spark: null,
    sparkLabel: "",
  };
}


// -------------------------------------------------------------- drawing --

export interface Box {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  base: number;
  /** Where the y labels end, and their size. */
  labelX: number;
  font: number;
  /** The x labels' line. */
  axisY: number;
}

export const COMPUTER_BOX: Box = { width: 1080, height: 260, left: 52, right: 1064, top: 16, base: 230, labelX: 42, font: 11, axisY: 252 };
export const PHONE_BOX: Box = { width: 318, height: 170, left: 52, right: 302, top: 16, base: 140, labelX: 42, font: 11, axisY: 162 };
/** TH-overview-nosales-p and -first-p draw their chart a little wider, in 10px. */
export const PHONE_EMPTY_BOX: Box = { width: 318, height: 170, left: 40, right: 302, top: 16, base: 140, labelX: 30, font: 10, axisY: 162 };

const f1 = (n: number) => n.toFixed(1);

/** The y axis: three equal steps over 0, the top at least a fifth above the
 *  highest point (R1.5k for R1,240, R15k for R8,460, R750 with no sales). */
export function yStep(maxRand: number): number {
  if (maxRand <= 0) return 250;
  const need = (maxRand * 1.2) / 3;
  const pow = 10 ** Math.floor(Math.log10(need));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * pow >= need) return m * pow;
  return 10 * pow;
}

/** "R1.5k", "R500", "R15k", "R0". */
export function randShort(rand: number): string {
  if (rand >= 1000) return `R${String(Math.round((rand / 1000) * 10) / 10)}k`;
  return `R${rand}`;
}

export interface Tick {
  y: number;
  label: string;
  base: boolean;
}

/** Smooth line through the points, as the drawings' curves: each inside point
 *  takes the weighted mean of its two slopes, held to three times the smaller
 *  one and flat at a peak or dip, so the line never overshoots (Fritsch–Carlson);
 *  the two ends take the slope to their neighbour. TH-overview-7d and -12m,
 *  with few points, are drawn flat at every point (`flat`). */
export function curve(pts: { x: number; y: number }[], flat = false): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M${f1(pts[0].x)},${f1(pts[0].y)}`;
  const n = pts.length;
  const sec: number[] = [];
  for (let i = 0; i < n - 1; i += 1) sec.push((pts[i + 1].y - pts[i].y) / (pts[i + 1].x - pts[i].x));
  const t: number[] = new Array(n);
  t[0] = sec[0];
  t[n - 1] = sec[n - 2];
  for (let i = 1; i < n - 1; i += 1) {
    const s0 = sec[i - 1];
    const s1 = sec[i];
    const h0 = pts[i].x - pts[i - 1].x;
    const h1 = pts[i + 1].x - pts[i].x;
    const p = (s0 * h1 + s1 * h0) / (h0 + h1);
    t[i] = Math.sign(s0) !== Math.sign(s1) || s0 === 0 ? 0 : Math.sign(p) * Math.min(Math.abs(p), 3 * Math.abs(s0), 3 * Math.abs(s1));
  }
  if (flat) t.fill(0);
  let d = `M${f1(pts[0].x)},${f1(pts[0].y)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const h = (pts[i + 1].x - pts[i].x) / 3;
    d += ` C${f1(pts[i].x + h)},${f1(pts[i].y + t[i] * h)} ${f1(pts[i + 1].x - h)},${f1(pts[i + 1].y - t[i + 1] * h)} ${f1(pts[i + 1].x)},${f1(pts[i + 1].y)}`;
  }
  return d;
}

export interface ChartDrawing {
  box: Box;
  ticks: Tick[];
  line: string;
  area: string;
  dots: { x: number; y: number; title: string }[];
  /** The hover strip's left edge and width for each point. */
  hit: { x: number; width: number }[];
  xLabels: { x: number; text: string; anchor: "start" | "middle" | "end" }[];
  last: { x: number; y: number; label: string | null };
}

/** Which points get an x label: TH-overview's weeks, the phone's ends and
 *  middle, every day of TH-overview-7d and every month of TH-overview-12m. */
function labelIndexes(n: number, phone: boolean, empty: boolean): number[] {
  if (n <= 12) return [...Array(n).keys()];
  if (phone) return empty ? [0, n - 1] : [0, Math.floor(n / 2), n - 1];
  const out: number[] = [];
  for (let i = 0; i <= n - 8; i += 7) out.push(i);
  out.push(n - 1);
  return out;
}

/** Whether the chart is drawn plain: TH-overview-7d, -12m, -first and -first-p
 *  mark each point only with its title over a 24px strip (no hover dot or
 *  guide), and the phone's first month takes only its two end labels. */
export function plainChart(s: Series, input: FigureInputs): boolean {
  return s.range !== "30d" || firstMonth(input);
}

export function drawChart(s: Series, box: Box, phone = false, plain = false): ChartDrawing {
  const n = s.points.length;
  const maxRand = Math.max(0, ...s.points.map((p) => p.cents / 100));
  const step = yStep(maxRand);
  const top = step * 3;
  const yOf = (cents: number) => box.base - ((cents / 100) / top) * (box.base - box.top);
  const gap = n > 1 ? (box.right - box.left) / (n - 1) : 0;
  const xOf = (i: number) => box.left + i * gap;
  const ticks: Tick[] = [3, 2, 1, 0].map((k) => ({ y: box.base - (k / 3) * (box.base - box.top), label: randShort(step * k), base: k === 0 }));
  const pts = s.points.map((p, i) => ({ x: xOf(i), y: yOf(p.cents) }));
  const line = curve(pts, s.range !== "30d");
  const area = `${line} L${f1(box.right)},${f1(box.base)} L${f1(box.left)},${f1(box.base)} Z`;
  const empty = s.totalCents === 0;
  const hitWidth = n === 30 && !plain ? gap : 24;
  const anchors = labelIndexes(n, phone, empty || plain);
  const last = pts[n - 1];
  return {
    box,
    ticks,
    line,
    area,
    dots: pts.map((p, i) => ({ ...p, title: `${s.points[i].title} · ${formatRand(s.points[i].cents)}` })),
    hit: pts.map((p) => ({ x: p.x - hitWidth / 2, width: hitWidth })),
    xLabels: anchors.map((i) => ({ x: xOf(i), text: s.points[i].label, anchor: i === 0 ? "start" : i === n - 1 ? "end" : "middle" })),
    last: { x: last.x, y: last.y, label: empty ? null : formatRand(s.points[n - 1].cents) },
  };
}

/** The tiles' small line: 12 values from 4 (highest) to 36 (lowest) across
 *  3 to 197 of a 200 by 40 box (TH-overview). */
export function drawSpark(values: number[]): { line: string; area: string; end: { x: number; y: number } } {
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const gap = 194 / (values.length - 1);
  const pts = values.map((v, i) => ({ x: 3 + i * gap, y: hi === lo ? 20 : 36 - ((v - lo) / (hi - lo)) * 32 }));
  const line = curve(pts);
  return { line, area: `${line} L197.0,40 L3.0,40 Z`, end: pts[pts.length - 1] };
}

export const formatCount = count;

export function rangeLabel(range: Range): string {
  return range === "7d" ? "last 7 days" : range === "12m" ? "last 12 months" : "last 30 days";
}

/** The chart's name for screen readers. */
export function chartLabel(s: Series, phone = false): string {
  if (s.totalCents === 0) return `No sales in the ${rangeLabel(s.range)}`;
  if (s.range === "12m") return `Sales each month for the last 12 months, ${formatRand(s.totalCents)} in total`;
  return phone ? `Sales each day for 30 days, ${formatRand(s.totalCents)} in total` : `Sales each day for the ${rangeLabel(s.range)}, ${formatRand(s.totalCents)} in total`;
}
