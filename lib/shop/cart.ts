// The shopper's cart, kept in the browser only: product ids and quantities,
// never prices (the server prices every order from its own catalogue).
// Safe to import from client components.

export interface CartLine {
  productId: string;
  qty: number;
}

export const MAX_LINES = 50;
export const MAX_QTY = 20;
export const CART_EVENT = "kgosi-cart-change";

export function cartKey(slug: string): string {
  return `kgosi-cart:${slug}`;
}

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

/** Cleans whatever was stored: valid ids, whole quantities 1-20, merged, at most 50 lines. */
export function sanitizeCart(raw: unknown): CartLine[] {
  if (!Array.isArray(raw)) return [];
  const merged = new Map<string, number>();
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const { productId, qty } = item as { productId?: unknown; qty?: unknown };
    if (typeof productId !== "string" || !ID_RE.test(productId)) continue;
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1) continue;
    merged.set(productId, Math.min(MAX_QTY, (merged.get(productId) ?? 0) + qty));
  }
  return [...merged.entries()].slice(0, MAX_LINES).map(([productId, qty]) => ({ productId, qty }));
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

export function addToCart(slug: string, productId: string, qty: number, maxQty = MAX_QTY): void {
  const lines = readCart(slug);
  const existing = lines.find((l) => l.productId === productId);
  const cap = Math.max(1, Math.min(MAX_QTY, maxQty));
  if (existing) existing.qty = Math.min(cap, existing.qty + qty);
  else lines.push({ productId, qty: Math.min(cap, qty) });
  writeCart(slug, lines);
}

export function cartCount(lines: CartLine[]): number {
  return lines.reduce((n, l) => n + l.qty, 0);
}
