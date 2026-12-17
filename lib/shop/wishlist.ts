// A shopper's wishlist for one store, kept in the browser only, as the original
// shop kept its wishlist (app/wishlist/useWishlist.ts): a list of product ids
// in localStorage, never names or prices. Each store has its own list, under a
// key scoped by the store's slug. The wishlist page shows only products the
// server still lists as active, so a removed or hidden product drops out.
// Safe to import from client components.

export const MAX_WISHLIST = 100;
export const WISHLIST_EVENT = "kgosi-wishlist-change";

export function wishlistKey(slug: string): string {
  return `kgosi-wishlist:${slug}`;
}

const ID_RE = /^[A-Za-z0-9_-]{1,40}$/;

/** Cleans whatever was stored: valid product ids, each once, at most 100. */
export function sanitizeWishlist(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const id of raw) {
    if (typeof id !== "string" || !ID_RE.test(id) || out.includes(id)) continue;
    out.push(id);
    if (out.length === MAX_WISHLIST) break;
  }
  return out;
}

export function readWishlist(slug: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    return sanitizeWishlist(JSON.parse(window.localStorage.getItem(wishlistKey(slug)) ?? "[]"));
  } catch {
    return [];
  }
}

export function writeWishlist(slug: string, ids: string[]): void {
  if (typeof window === "undefined") return;
  const clean = sanitizeWishlist(ids);
  try {
    if (clean.length === 0) window.localStorage.removeItem(wishlistKey(slug));
    else window.localStorage.setItem(wishlistKey(slug), JSON.stringify(clean));
  } catch {
    // Storage full or blocked: the wishlist just won't persist.
  }
  window.dispatchEvent(new CustomEvent(WISHLIST_EVENT, { detail: { slug } }));
}

export function removeFromWishlist(slug: string, id: string): void {
  writeWishlist(
    slug,
    readWishlist(slug).filter((x) => x !== id),
  );
}

/** Keeps only the ids of products the store still lists; writes back only on a change. */
export function pruneWishlist(slug: string, known: ReadonlySet<string>): string[] {
  const ids = readWishlist(slug);
  const kept = ids.filter((id) => known.has(id));
  if (kept.length !== ids.length) writeWishlist(slug, kept);
  return kept;
}
