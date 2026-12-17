// A Kgosi store's Collection page state: the same browse model as the original
// shop (lib/catalog: search, availability, size, max price, sort, grid or
// list, all in the URL), with the store's own categories in place of the
// shop's departments and prices in cents. Pure and client-safe.
import type { SMProduct } from "@/components/ui/types";
import { SHOP_SORTS, sortSizes, type ShopSort, type ShopView } from "@/lib/catalog";

export interface StoreBrowseState {
  q: string;
  /** One of the store's categories, or "" for all. */
  cat: string;
  avail: string[];
  sizes: string[];
  /** Highest price shown, in cents; 0 means no limit. */
  maxPrice: number;
  sort: ShopSort;
  view: ShopView;
}

/** The Collection page's search box, and the address fragment that asks the
 *  page to put the cursor in it on arrival (the header's search icon, as the
 *  original header's search opened with its box focused). */
export const SEARCH_INPUT_ID = "store-search";
export const SEARCH_HASH = "#search";

export const DEFAULT_BROWSE: StoreBrowseState = {
  q: "",
  cat: "",
  avail: [],
  sizes: [],
  maxPrice: 0,
  sort: "featured",
  view: "grid",
};

/** The price slider's bounds for a store, in cents, on whole R10 steps. */
export const PRICE_STEP_CENTS = 1000;

export function priceBounds(products: Pick<SMProduct, "price">[]): { min: number; max: number } {
  if (products.length === 0) return { min: 0, max: PRICE_STEP_CENTS };
  const prices = products.map((p) => p.price);
  const min = Math.floor(Math.min(...prices) / PRICE_STEP_CENTS) * PRICE_STEP_CENTS;
  let max = Math.ceil(Math.max(...prices) / PRICE_STEP_CENTS) * PRICE_STEP_CENTS;
  if (max <= min) max = min + PRICE_STEP_CENTS;
  return { min, max };
}

const list = (v: string | null) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

const SORT_VALUES = SHOP_SORTS.map((s) => s.value) as string[];

/** Reads the state from a query string; categories outside the store's are ignored. */
export function parseBrowse(search: string | URLSearchParams, categories: string[]): StoreBrowseState {
  const p = typeof search === "string" ? new URLSearchParams(search) : search;
  const cat = p.get("category") ?? "";
  const max = Number(p.get("max"));
  const sort = p.get("sort") ?? "";
  return {
    q: (p.get("q") ?? "").slice(0, 100),
    cat: categories.includes(cat) ? cat : "",
    avail: list(p.get("avail")).filter((a) => a === "instock" || a === "soldout"),
    sizes: list(p.get("size")).slice(0, 20),
    maxPrice: Number.isInteger(max) && max > 0 ? max : 0,
    sort: (SORT_VALUES.includes(sort) ? sort : "featured") as ShopSort,
    view: p.get("view") === "list" ? "list" : "grid",
  };
}

/** Writes the state as a query string (defaults left out), "" when nothing is set. */
export function browseToQuery(s: StoreBrowseState): string {
  const p = new URLSearchParams();
  if (s.q.trim()) p.set("q", s.q.trim());
  if (s.cat) p.set("category", s.cat);
  if (s.avail.length) p.set("avail", s.avail.join(","));
  if (s.sizes.length) p.set("size", s.sizes.join(","));
  if (s.maxPrice > 0) p.set("max", String(s.maxPrice));
  if (s.sort !== "featured") p.set("sort", s.sort);
  if (s.view !== "grid") p.set("view", s.view);
  const qs = p.toString();
  return qs ? `?${qs}` : "";
}

/** Does a product match the search words? Every word must appear in its name or category. */
export function matchesQuery(p: SMProduct, q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = `${p.name} ${p.collection}`.toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Applies search, category, filters and sort, keeping the store's own order for "Featured". */
export function applyBrowse<T extends SMProduct>(products: T[], s: StoreBrowseState): T[] {
  const out = products.filter((p) => {
    if (!matchesQuery(p, s.q)) return false;
    if (s.cat && p.cat !== s.cat) return false;
    if (s.avail.includes("instock") && p.soldOut) return false;
    if (s.avail.includes("soldout") && !p.soldOut) return false;
    if (s.sizes.length && !(p.sizes ?? []).some((z) => s.sizes.includes(z))) return false;
    if (s.maxPrice > 0 && p.price > s.maxPrice) return false;
    return true;
  });
  const time = (p: SMProduct) => (p.createdAt ? Date.parse(p.createdAt) || 0 : 0);
  return [...out].sort((a, b) => {
    if (s.sort === "low") return a.price - b.price;
    if (s.sort === "high") return b.price - a.price;
    if (s.sort === "name") return a.name.localeCompare(b.name);
    if (s.sort === "newest") return time(b) - time(a);
    return 0;
  });
}

/** How many filters are on (search, category and sort don't count), as the original. */
export function browseFilterCount(s: StoreBrowseState): number {
  return s.avail.length + s.sizes.length + (s.maxPrice > 0 ? 1 : 0);
}

/** Sizes on offer among the products (plus any already picked), in picker order. */
export function sizeOptionsOf(products: SMProduct[], picked: string[]): string[] {
  const all = new Set<string>(picked);
  for (const p of products) for (const z of p.sizes ?? []) all.add(z);
  return sortSizes([...all]);
}
