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
  lines: { productId: string | null; size: string; qty: number }[];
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

/** "Add your last order again · R234". */
export const addLastLabel = (cents: number) => `Add your last order again · ${formatRand(cents)}`;

/** The page's list from the shopper's paid orders (newest first) and the store's products now. */
export function buyAgainView(orders: BoughtOrder[], products: ShelfProduct[]): BuyAgainView {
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
          priceCents: p.priceCents,
          compareAtCents: p.compareAtCents !== null && p.compareAtCents > p.priceCents ? p.compareAtCents : null,
          unit: unitLine(p),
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
  const items = [...seen.values()]
    .map((i) => ({ ...i, bought: boughtLine(i.times, new Date(i.lastAt)) }))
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
  return { items, groups, lastOrder, lastOrderCents };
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
