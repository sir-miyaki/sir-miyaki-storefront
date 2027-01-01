// The shopper's cart, kept in the browser only: product ids, sizes and
// quantities, never prices (the server prices every order from its own catalogue).
// Safe to import from client components.
import { VARIANT_RE } from "./variant";

export interface CartLine {
  productId: string;
  /** The size label the shopper picked, or "" for a product without sizes. */
  size: string;
  qty: number;
}

export const MAX_LINES = 50;
export const MAX_QTY = 20;
export const CART_EVENT = "kgosi-cart-change";

export function cartKey(slug: string): string {
  return `kgosi-cart:${slug}`;
}

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;
/** A size label (letters, digits, spaces and . / + -, up to 12 characters),
 *  with a colour after "|" for a product sold in colours (lib/shop/variant.ts). */
export const SIZE_RE = VARIANT_RE;

/** One key per product and size, so the same product in two sizes is two lines. */
export function lineKey(productId: string, size: string): string {
  return `${productId}|${size}`;
}

/** Cleans whatever was stored: valid ids and sizes, whole quantities 1-20, merged, at most 50 lines. */
export function sanitizeCart(raw: unknown): CartLine[] {
  if (!Array.isArray(raw)) return [];
  const merged = new Map<string, CartLine>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { productId, qty, size: rawSize } = item as { productId?: unknown; qty?: unknown; size?: unknown };
    if (typeof productId !== "string" || !ID_RE.test(productId)) continue;
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1) continue;
    // Carts saved before sizes existed have no size: that is the "" size.
    const size = rawSize === undefined ? "" : rawSize;
    if (typeof size !== "string" || !SIZE_RE.test(size) || size.trim() !== size) continue;
    const key = lineKey(productId, size);
    const prev = merged.get(key);
    merged.set(key, { productId, size, qty: Math.min(MAX_QTY, (prev?.qty ?? 0) + qty) });
  }
  return [...merged.values()].slice(0, MAX_LINES);
}

export function readCart(slug: string): CartLine[] {
  if (typeof window === "undefined") return [];
  try {
    return sanitizeCart(JSON.parse(window.localStorage.getItem(cartKey(slug)) ?? "[]"));
  } catch {
    return [];
  }
}

export function writeCart(slug: string, lines: CartLine[]): void {
  if (typeof window === "undefined") return;
  const clean = sanitizeCart(lines);
  try {
    if (clean.length === 0) window.localStorage.removeItem(cartKey(slug));
    else window.localStorage.setItem(cartKey(slug), JSON.stringify(clean));
  } catch {
    // Storage full or blocked: the cart just won't persist.
  }
  window.dispatchEvent(new CustomEvent(CART_EVENT, { detail: { slug } }));
}

export function addToCart(slug: string, productId: string, size: string, qty: number, maxQty = MAX_QTY): void {
  const lines = readCart(slug);
  const existing = lines.find((l) => l.productId === productId && l.size === size);
  const cap = Math.max(1, Math.min(MAX_QTY, maxQty));
  if (existing) existing.qty = Math.min(cap, existing.qty + qty);
  else lines.push({ productId, size, qty: Math.min(cap, qty) });
  writeCart(slug, lines);
}

/** Sets one line's quantity; 0 or less removes it. */
export function setCartQty(slug: string, productId: string, size: string, qty: number, maxQty = MAX_QTY): void {
  const cap = Math.max(1, Math.min(MAX_QTY, maxQty));
  const lines = readCart(slug)
    .map((l) => (l.productId === productId && l.size === size ? { ...l, qty: Math.min(cap, Math.floor(qty)) } : l))
    .filter((l) => l.qty >= 1);
  writeCart(slug, lines);
}

export function cartCount(lines: CartLine[]): number {
  return lines.reduce((n, l) => n + l.qty, 0);
}
