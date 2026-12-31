// GN-buyagain (canvas 2, 1440 and 390): what a signed-in shopper bought in
// this store, as the page lists it. Pure and client-safe. Only the shopper's
// paid orders count (lib/shop/buy-again-data.ts reads them); prices, photos
// and stock always come from the products as they are now, never the order.
import { formatRand } from "@/lib/plans";
import { MAX_QTY } from "./cart";
import { unitLine, type UnitFields } from "./unit-line";

/** Where the page lives; StoreShell's menu and footer link here too. */
export const buyAgainPath = (slug: string) => `/${slug}/buy-again`;

/** One paid order, newest first, as buy-again-data reads it. */
export interface BoughtOrder {
  placedAt: Date;
  lines: { productId: string | null; size: string; qty: number; remind?: boolean }[];
}

/** A product as it is in the store now. */
export interface ShelfProduct extends UnitFields {
  id: string;
  slug: string;
  name: string;
  compareAtCents: number | null;
  image: string | null;
  /** In stock now: the product's stock, or the bought size's. */
  stockOf: (size: string) => number;
  /** The card group (sub-aisle or aisle) the chips filter by. */
  group: string;
  /** The aisle's icon, drawn where the product has no photo. */
  icon: string;
  /** A bought size's price now (step 16, priced sizes); missing uses priceCents. */
  priceOf?: (size: string) => number;
  /** The line under the price ("R78.43 per kg"); missing uses the price per kilo line. */
  unitOf?: (size: string) => string | null;
  /** PT-buyagain: a reorder reminder's weeks, and the reminder box's name. */
  remindWeeks?: number | null;
  remindName?: string;
  /** PT-buyagain: another bag size of the same food that is in stock now
   *  ("7 kg"), for a bought size that sold out; null when none is. */
  inStockSize?: (size: string) => string | null;
}

export interface BoughtItem {
  productId: string;
  size: string;
  slug: string;
  name: string;
  priceCents: number;
  /** Only when it is more than the price now. */
  compareAtCents: number | null;
  unit: string | null;
  image: string | null;
  icon: string;
  group: string;
  /** "Bought 3 times · last on 17 Dec". */
  bought: string;
  stock: number;
  soldOut: boolean;
  /** How many paid orders it was in, and when the newest was placed. */
  times: number;
  lastAt: number;
  /** How many the last order had, when it was in it. */
  lastQty: number | null;
  /** PT-buyagain: "due about now" is drawn bold after the line. */
  due?: boolean;
}

/** PT-buyagain's reorder reminder box: the product, how often and the next email. */
export interface ReminderBox {
  name: string;
  slug: string;
  weeks: number;
  next: string;
}

export interface BuyAgainView {
  /** Most bought first. */
  items: BoughtItem[];
  /** The groups of what was bought, in first-seen order of the list. */
  groups: string[];
  /** The last order's lines that can be added now: product, size, qty capped by stock. */
  lastOrder: { productId: string; size: string; qty: number; max: number }[];
  /** The last order again at today's prices, in cents. */
  lastOrderCents: number;
  /** When the last order was placed (PT-bag's "Last time on 21 Nov"), or null. */
  lastPlacedAt: string | null;
  /** PT-buyagain's reminder box: the newest line bought with a reminder on. */
  reminder: ReminderBox | null;
}

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
/** A reorder is "due about now" from this many days before its usual day. */
export const DUE_DAYS = 3;

/** "Bought 4 times · usually every 4 weeks", then " · due about now" (drawn
 *  bold) when that many weeks have nearly passed; not yet due, the usual
 *  "last on" date stands in (undrawn). */
export function usualLine(times: number, last: Date, weeks: number, now: Date): { text: string; due: boolean } {
  const head = times === 1 ? "Bought once" : `Bought ${times} times`;
  const due = now.getTime() >= last.getTime() + weeks * WEEK_MS - DUE_DAYS * 24 * 60 * 60 * 1000;
  return { text: `${head} · usually every ${weeks} ${weeks === 1 ? "week" : "weeks"}${due ? "" : ` · last on ${shortDate(last)}`}`, due };
}

/** The next reminder email: the bought day plus the weeks, again until it is after now. */
export function nextReminder(bought: Date, weeks: number, now: Date): Date {
  let t = bought.getTime() + weeks * WEEK_MS;
  while (t <= now.getTime()) t += weeks * WEEK_MS;
  return new Date(t);
}

const DATE = new Intl.DateTimeFormat("en-ZA", { day: "numeric", month: "short", timeZone: "Africa/Johannesburg" });

/** "17 Dec", the South African date. */
export function shortDate(d: Date): string {
  const parts = DATE.formatToParts(d);
  const day = String(Number(parts.find((p) => p.type === "day")?.value));
  const month = parts.find((p) => p.type === "month")?.value.replace(".", "") ?? "";
  return `${day} ${month}`;
}

/** "Bought 3 times · last on 17 Dec", or "Bought once · on 10 Dec". */
export function boughtLine(times: number, last: Date): string {
  return times === 1 ? `Bought once · on ${shortDate(last)}` : `Bought ${times} times · last on ${shortDate(last)}`;
}

/** PT-buyagain's line for a sold-out bag size: "the 7 kg bag of the same food is in stock". */
export const inStockLine = (size: string) => `the ${size} bag of the same food is in stock`;

/** "Add your last order again · R234". */
export const addLastLabel = (cents: number) => `Add your last order again · ${formatRand(cents)}`;

/** The page's list from the shopper's paid orders (newest first) and the store's products now. */
export function buyAgainView(orders: BoughtOrder[], products: ShelfProduct[], now: Date = new Date()): BuyAgainView {
  const byId = new Map(products.map((p) => [p.id, p]));
  const seen = new Map<string, BoughtItem>();
  const sorted = [...orders].sort((a, b) => b.placedAt.getTime() - a.placedAt.getTime());
  sorted.forEach((order, index) => {
    const inThis = new Set<string>();
    for (const line of order.lines) {
      const p = line.productId ? byId.get(line.productId) : undefined;
      if (!p) continue;
      const key = `${p.id}\u0000${line.size}`;
      let item = seen.get(key);
      if (!item) {
        const stock = Math.max(0, p.stockOf(line.size));
        item = {
          productId: p.id,
          size: line.size,
          slug: p.slug,
          name: p.name,
          priceCents: p.priceOf ? p.priceOf(line.size) : p.priceCents,
          compareAtCents: p.compareAtCents !== null && p.compareAtCents > p.priceCents ? p.compareAtCents : null,
          unit: p.unitOf ? p.unitOf(line.size) : unitLine(p),
          image: p.image,
          icon: p.icon,
          group: p.group,
          bought: "",
          stock,
          soldOut: stock <= 0,
          times: 0,
          lastAt: order.placedAt.getTime(),
          lastQty: null,
        };
        seen.set(key, item);
      }
      if (index === 0) item.lastQty = (item.lastQty ?? 0) + line.qty;
      if (!inThis.has(key)) {
        inThis.add(key);
        item.times += 1;
      }
    }
  });
  const weeksOf = new Map(products.map((p) => [p.id, p.remindWeeks ?? null]));
  const items = [...seen.values()]
    .map((i) => {
      const weeks = weeksOf.get(i.productId);
      // PT-buyagain: "· the 7 kg bag of the same food is in stock", from real stock.
      const other = i.soldOut ? (byId.get(i.productId)?.inStockSize?.(i.size) ?? null) : null;
      if (other) return { ...i, bought: `${boughtLine(i.times, new Date(i.lastAt))} · ${inStockLine(other)}` };
      if (!weeks) return { ...i, bought: boughtLine(i.times, new Date(i.lastAt)) };
      const u = usualLine(i.times, new Date(i.lastAt), weeks, now);
      return { ...i, bought: u.text, due: u.due };
    })
    .sort((a, b) => b.times - a.times || b.lastAt - a.lastAt || a.name.localeCompare(b.name));
  const groups: string[] = [];
  for (const i of items) if (!groups.includes(i.group)) groups.push(i.group);
  const lastOrder = items
    .filter((i) => i.lastQty !== null && !i.soldOut)
    .map((i) => {
      const max = Math.min(MAX_QTY, i.stock);
      return { productId: i.productId, size: i.size, qty: Math.min(i.lastQty!, max), max };
    });
  const priceOf = new Map(items.map((i) => [`${i.productId}\u0000${i.size}`, i.priceCents]));
  const lastOrderCents = lastOrder.reduce((sum, l) => sum + l.qty * priceOf.get(`${l.productId}\u0000${l.size}`)!, 0);
  // The newest paid line bought with a reminder on, for a product that still offers one.
  let reminder: ReminderBox | null = null;
  for (const order of sorted) {
    const line = order.lines.find((l) => l.remind && l.productId && byId.get(l.productId)?.remindWeeks);
    if (!line) continue;
    const p = byId.get(line.productId!)!;
    reminder = { name: p.remindName || p.name, slug: p.slug, weeks: p.remindWeeks!, next: shortDate(nextReminder(order.placedAt, p.remindWeeks!, now)) };
    break;
  }
  return { items, groups, lastOrder, lastOrderCents, lastPlacedAt: sorted[0] ? sorted[0].placedAt.toISOString() : null, reminder };
}

export type BuyAgainTab = { kind: "most" } | { kind: "last" } | { kind: "group"; group: string };

/** The rows a tab and the search box show. */
export function shownItems(items: BoughtItem[], tab: BuyAgainTab, query: string): BoughtItem[] {
  let rows = items;
  if (tab.kind === "last") rows = rows.filter((i) => i.lastQty !== null);
  else if (tab.kind === "group") rows = rows.filter((i) => i.group === tab.group);
  const q = query.trim().toLowerCase().slice(0, 100);
  if (q) rows = rows.filter((i) => i.name.toLowerCase().includes(q) || i.group.toLowerCase().includes(q));
  return rows;
}
