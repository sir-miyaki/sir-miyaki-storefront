// The Grocery bag page (step 8, designs GN-cart, GR-cart-empty,
// GR-cart-soldout, GR-cart-fewer and GR-cart-free, approved): what the bag
// shows once the server has checked every line against the store's products
// as they are now, and the words for it. Pure and client-safe: the browser
// keeps only product ids, sizes and quantities, never prices or stock.
import { formatRand } from "@/lib/plans";
import { MAX_QTY, SIZE_RE, lineKey, type CartLine } from "./cart";

/** The most items the bag check takes in either list; a longer one is refused before it is read. */
export const MAX_SENT = 200;
import { deliveryCharge } from "./delivery";
import { bigItemCharge } from "./big-item";
import { cleanName, splitVariant, variantBase } from "./variant";
export { bigItemCharge };

/** One bag line as the server priced it just now. */
export interface BagRow {
  id: string;
  productId: string;
  size: string;
  name: string;
  href: string;
  image: string;
  kicker: string;
  unitCents: number;
  /** How many the bag holds now (after any cut to what's left). */
  qty: number;
  /** How many can be bought now. */
  available: number;
  status: "ok" | "soldout" | "fewer";
  /** For "fewer": how many the shopper had. */
  had: number;
  /** A big item (step 16, HD-bag): two people bring it inside. */
  bigItem?: boolean;
  /** HD-bag summary's name for it ("Rattan chair"); on a gift store every
   *  line's ("candle"), for GF-bag's "Send the candle ahead". */
  shortName?: string;
  /** The gift stores' line under the kicker (step 16, GF-bag's "Ready to
   *  send.", TY-bag's "Small parts. Not for children under 3."); in place of
   *  HD-bag's delivery lines. */
  note?: string;
  /** Days to make it first (GF-bag's "Made to order"); missing: ready to send. */
  makeDays?: number;
  /** The name the shopper added (GF-bag's "Name: Lerato"), or missing. */
  personal?: string;
  /** GF-bag's sold-out line: a similar piece that can be bought now. */
  similar?: { productId: string; name: string; priceCents: number; shortName: string };
  /** PT-bag (step 16): the product asks "If this size sells out", and its
   *  reorder reminder's weeks. */
  asksSellOut?: boolean;
  remindWeeks?: number;
  /** PH-bag (step 16): the phones it is made for, and its line for any phone. */
  fits?: string[];
  fitNote?: string;
  /** PH-bag's sold-out row (step 16): the same product in a colour that is
   *  in stock now ("Swap for sage"), and the word for what it is ("case"). */
  swap?: BagSwap;
}

/** PH-bag's swap: another colour of the same pick with stock, priced now. */
export interface BagSwap {
  pick: string;
  colour: string;
  soldColour: string;
  word: string;
  priceCents: number;
}

/** The facts the server knows about a product for the bag. */
export interface BagProduct {
  id: string;
  name: string;
  href: string;
  image: string;
  kicker: string;
  priceCents: number;
  /** How many can be bought, by size ("" for a product without sizes). */
  stockBySize: Record<string, number>;
  hasSizes: boolean;
  /** A pick's own price (step 16, a price per size); missing uses priceCents. */
  priceBySize?: Record<string, number>;
  /** A pick's own line under the name ("Large · Blush clay · H 32 cm"); missing uses kicker. */
  kickerBySize?: Record<string, string>;
  bigItem?: boolean;
  shortName?: string;
  /** The gift stores' extras for every line of this product (step 16). */
  note?: string;
  makeDays?: number;
  similar?: BagRow["similar"];
  /** The most letters of a name it takes (GF-product); missing: none. */
  nameMax?: number;
  asksSellOut?: boolean;
  remindWeeks?: number;
  /** PH-bag (step 16): the phones it is made for, and its line for any phone. */
  fits?: string[];
  fitNote?: string;
  /** PH-bag: by sold-out pick, the colour to swap to. */
  swapBySize?: Record<string, BagSwap>;
}

/** Checks saved lines against the products as they are now. Lines for
 *  products that are gone (or a size they no longer have) are dropped. */
export function checkBag(lines: CartLine[], products: BagProduct[]): BagRow[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const rows: BagRow[] = [];
  for (const line of lines) {
    const p = byId.get(line.productId);
    if (!p) continue;
    // A name the shopper added rides after the pick (GF-product): the pick
    // decides stock and price, and the name must be one this product takes.
    const pick = variantBase(line.size);
    const { name } = splitVariant(line.size);
    if (name && cleanName(name, p.nameMax ?? 0) !== name) continue;
    if (!Object.hasOwn(p.stockBySize, pick)) continue;
    const available = Math.max(0, Math.min(MAX_QTY, p.stockBySize[pick] ?? 0));
    const status: BagRow["status"] = available <= 0 ? "soldout" : line.qty > available ? "fewer" : "ok";
    rows.push({
      id: lineKey(line.productId, line.size),
      productId: p.id,
      size: line.size,
      name: p.name,
      href: p.href,
      image: p.image,
      kicker: [p.kickerBySize?.[pick] ?? p.kicker, name ? `Name: ${name}` : ""].filter(Boolean).join(" · "),
      unitCents: p.priceBySize?.[pick] ?? p.priceCents,
      qty: status === "fewer" ? available : status === "soldout" ? 0 : line.qty,
      available,
      status,
      had: line.qty,
      ...(p.bigItem ? { bigItem: true, shortName: p.shortName || p.name } : {}),
      ...(p.note ? { note: p.note } : {}),
      ...(p.makeDays ? { makeDays: p.makeDays } : {}),
      ...(name ? { personal: name } : {}),
      ...(p.similar ? { similar: p.similar } : {}),
      ...(!p.bigItem && p.shortName ? { shortName: p.shortName } : {}),
      ...(p.asksSellOut ? { asksSellOut: true } : {}),
      ...(p.remindWeeks ? { remindWeeks: p.remindWeeks } : {}),
      ...(p.fits ? { fits: p.fits, fitNote: p.fitNote ?? "" } : {}),
      ...(status === "soldout" && !name && p.swapBySize?.[pick] ? { swap: p.swapBySize[pick] } : {}),
    });
  }
  return rows;
}

/** The saved lines to keep in the browser after a check: sold-out lines leave
 *  the bag (they are no longer paid for), short lines drop to what's left. */
export function fixedLines(rows: BagRow[]): CartLine[] {
  return rows.filter((r) => r.status !== "soldout").map((r) => ({ productId: r.productId, size: r.size, qty: r.qty }));
}

/** Subtotal, delivery, the big-item fee and total of the lines that can be
 *  bought. The fee (step 16, HD-bag) is added once when any big item is in
 *  the bag and the store sets one; checkout works it out the same way. */
export function bagTotals(rows: BagRow[], deliveryCents: number, freeFromCents: number | null, bigItemFeeCents: number | null = null, extras: { giftCents?: number; aheadCents?: number } = {}) {
  const buying = rows.filter((r) => r.status !== "soldout");
  const subtotal = buying.reduce((n, r) => n + r.unitCents * r.qty, 0);
  const delivery = subtotal > 0 ? deliveryCharge(subtotal, deliveryCents, freeFromCents) : 0;
  const bigItem = bigItemCharge(buying.some((r) => r.bigItem && r.qty > 0), bigItemFeeCents);
  // The gift stores' wrap and "Send it ahead" fee (step 16), as checkout charges them.
  const gift = subtotal > 0 ? Math.max(0, extras.giftCents ?? 0) : 0;
  const ahead = subtotal > 0 ? Math.max(0, extras.aheadCents ?? 0) : 0;
  return { subtotal, delivery, bigItem, gift, ahead, total: subtotal + delivery + bigItem + gift + ahead, free: subtotal > 0 && delivery === 0 };
}

/** GF-bag's "Send the candle ahead" offer: the first ready piece and the
 *  first made-to-order piece, when the bag holds both; null otherwise. */
export function aheadPair(rows: BagRow[]): { ready: BagRow; made: BagRow } | null {
  const buying = rows.filter((r) => r.status !== "soldout" && r.qty > 0);
  const ready = buying.find((r) => !r.makeDays);
  const made = buying.find((r) => (r.makeDays ?? 0) > 0);
  return ready && made ? { ready, made } : null;
}


/** "Bag · 2 items", "Bag · 0 items", or with a sold-out line "Bag · 1 item to buy". */
export function bagKickerLine(count: number, anySoldOut: boolean): string {
  const items = `${count} ${count === 1 ? "item" : "items"}`;
  return anySoldOut ? `Bag · ${items} to buy` : `Bag · ${items}`;
}

/** GR-cart-soldout's notice. */
export function soldOutNotice(name: string): string {
  return `${name} sold out after you added them. We took them off your total, so you won’t pay for them.`;
}

/** A product name inside a sentence, more than one: "Seasonal fruit box" →
 *  "seasonal fruit boxes"; "Potatoes (7 kg)" stays as it is. */
export function pluralName(name: string): string {
  const lower = name.charAt(0).toLowerCase() + name.slice(1);
  const at = lower.indexOf(" (");
  const head = at < 0 ? lower : lower.slice(0, at);
  const tail = at < 0 ? "" : lower.slice(at);
  let plural: string;
  if (/s$/i.test(head)) plural = head;
  else if (/(x|z|ch|sh)$/i.test(head)) plural = `${head}es`;
  else if (/[^aeiou]y$/i.test(head)) plural = `${head.slice(0, -1)}ies`;
  else plural = `${head}s`;
  return plural + tail;
}

/** GR-cart-fewer's notice: "Only 2 seasonal fruit boxes are left, so we changed 3 to 2. Your total is updated." */
export function fewerNotice(name: string, left: number, had: number): string {
  const what = left === 1 ? `1 ${name.charAt(0).toLowerCase() + name.slice(1)} is` : `${left} ${pluralName(name)} are`;
  return `Only ${what} left, so we changed ${had} to ${left}. Your total is updated.`;
}

/** GR-cart-fewer's line on the row: "Only 2 left. You had 3." */
export function fewerRowNote(left: number, had: number): string {
  return `Only ${left} left. You had ${had}.`;
}

/** GR-cart-free's line under Delivery: "Free on orders of R1,500 or more". */
export function freeDeliveryNote(freeFromCents: number): string {
  return `Free on orders of ${formatRand(freeFromCents)} or more`;
}

export const EMPTY_BAG = {
  title: "Your bag is empty",
  body: "Nothing in here yet. Fresh fruit, veg and pantry basics are a tap away.",
  shop: "Shop all",
  recipes: "This week’s recipes",
  startWith: "Start with",
  saved: "Saved something earlier?",
  wishlist: "Open your wishlist",
} as const;

/** Things saved for later, kept in the browser like the bag (ids and sizes only). */
export interface SavedLine {
  productId: string;
  size: string;
}
export const MAX_SAVED = 50;
export const SAVED_EVENT = "kgosi-saved-change";
export const savedKey = (slug: string) => `kgosi-saved:${slug}`;
const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

export function sanitizeSaved(raw: unknown): SavedLine[] {
  if (!Array.isArray(raw)) return [];
  const out = new Map<string, SavedLine>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { productId, size } = item as { productId?: unknown; size?: unknown };
    if (typeof productId !== "string" || !ID_RE.test(productId)) continue;
    if (typeof size !== "string" || !SIZE_RE.test(size) || size.trim() !== size) continue;
    out.set(lineKey(productId, size), { productId, size });
  }
  return [...out.values()].slice(0, MAX_SAVED);
}

export function readSaved(slug: string): SavedLine[] {
  if (typeof window === "undefined") return [];
  try {
    return sanitizeSaved(JSON.parse(window.localStorage.getItem(savedKey(slug)) ?? "[]"));
  } catch {
    return [];
  }
}

export function writeSaved(slug: string, lines: SavedLine[]): void {
  if (typeof window === "undefined") return;
  const clean = sanitizeSaved(lines);
  try {
    if (clean.length === 0) window.localStorage.removeItem(savedKey(slug));
    else window.localStorage.setItem(savedKey(slug), JSON.stringify(clean));
  } catch {
    // Storage full or blocked: the list just won't persist.
  }
  window.dispatchEvent(new CustomEvent(SAVED_EVENT, { detail: { slug } }));
}

/** PH-bag (step 16): for each sold-out pick of a product with colours, the
 *  first other colour of the same size that is in stock now. */
export function colourSwaps(picks: { v: string; stock: number; priceCents: number }[], word: string): Record<string, BagSwap> {
  const out: Record<string, BagSwap> = {};
  for (const k of picks) {
    if (k.stock > 0) continue;
    const { size, colour } = splitVariant(k.v);
    if (!colour) continue;
    const other = picks.find((o) => o.stock > 0 && splitVariant(o.v).size === size && splitVariant(o.v).colour !== colour);
    if (other) out[k.v] = { pick: other.v, colour: splitVariant(other.v).colour, soldColour: colour, word, priceCents: other.priceCents };
  }
  return out;
}

/** PH-bag's sold-out row words: "Sold out for Demo phone A2" (the phone the
 *  line is for; with none picked, "Sold out since you added it", undrawn), and
 *  "The same case in sage fits your phone, R229. We only offer swaps that fit
 *  the phone you chose." */
export function swapWords(swap: BagSwap, phone: string) {
  return {
    kicker: phone ? `Sold out for ${phone}` : "Sold out since you added it",
    line: `The same ${swap.word} in ${swap.colour.toLowerCase()} fits your phone, ${formatRand(swap.priceCents)}. We only offer swaps that fit the phone you chose.`,
    button: `Swap for ${swap.colour.toLowerCase()}`,
  };
}
