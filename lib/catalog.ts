// Shop taxonomy and the pure browse helpers behind /shop.
//
// Product types roll up into three departments (Clothing, Footwear,
// Accessories), the way most shops lay out their menus. The older drop002 /
// core / access buckets stay as the "Collection" filter.
//
// Everything here is pure and client-safe: the shop page reads and writes its
// filters through `parseShopState` / `shopStateToQuery`, so a filtered view is a
// plain link and the back button walks through earlier filters.

import type { SMProduct } from "@/components/ui/types";

export interface SMDepartment {
  value: string;
  label: string;
}

export interface SMProductType {
  value: string;
  label: string;
  dept: string;
}

export const SM_DEPARTMENTS: SMDepartment[] = [
  { value: "clothing", label: "Clothing" },
  { value: "footwear", label: "Footwear" },
  { value: "accessories", label: "Accessories" },
];

export const SM_PRODUCT_TYPES: SMProductType[] = [
  { value: "tees", label: "T-Shirts", dept: "clothing" },
  { value: "hoodies", label: "Hoodies & Knits", dept: "clothing" },
  { value: "jackets", label: "Jackets", dept: "clothing" },
  { value: "pants", label: "Pants", dept: "clothing" },
  { value: "shorts", label: "Shorts", dept: "clothing" },
  { value: "sneakers", label: "Sneakers", dept: "footwear" },
  { value: "hats", label: "Hats & Caps", dept: "accessories" },
  { value: "bags", label: "Bags", dept: "accessories" },
];

export const SM_COLLECTIONS = [
  { value: "drop002", label: "Drop 002" },
  { value: "core", label: "Core" },
  { value: "access", label: "Accessories" },
];

export const SHOP_SORTS = [
  { value: "featured", label: "Featured" },
  { value: "newest", label: "Newest" },
  { value: "low", label: "Price · low to high" },
  { value: "high", label: "Price · high to low" },
  { value: "name", label: "Name · A–Z" },
] as const;

export type ShopSort = (typeof SHOP_SORTS)[number]["value"];
export type ShopView = "grid" | "list";

/** Price slider bounds (integer ZAR). */
export const PRICE_MIN = 450;
export const PRICE_MAX = 3000;

/** The department a product type belongs to, or undefined. */
export function deptOfType(type?: string | null): string | undefined {
  return SM_PRODUCT_TYPES.find((t) => t.value === type)?.dept;
}

/** The product types that sit under a department ("" = every type). */
export function typesInDept(dept: string): SMProductType[] {
  return dept ? SM_PRODUCT_TYPES.filter((t) => t.dept === dept) : SM_PRODUCT_TYPES;
}

export function typeLabel(type?: string | null): string {
  return SM_PRODUCT_TYPES.find((t) => t.value === type)?.label ?? "";
}

export function deptLabel(dept?: string | null): string {
  return SM_DEPARTMENTS.find((d) => d.value === dept)?.label ?? "";
}

const SIZE_RANK = ["XXS", "XS", "S", "M", "L", "XL", "XXL"];

/** Sort size labels the way a size picker reads: XS→XL, then shoe sizes by number. */
export function sortSizes(sizes: string[]): string[] {
  const rank = (s: string) => {
    const i = SIZE_RANK.indexOf(s.toUpperCase());
    if (i >= 0) return i;
    const n = parseFloat(s.replace(/[^\d.]/g, ""));
    return Number.isFinite(n) ? 100 + n : 1000;
  };
  return [...sizes].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
}

/** Everything the shop's filters, search, sort and layout can hold. */
export interface ShopState {
  q: string;
  dept: string;
  types: string[];
  collections: string[];
  avail: string[];
  sizes: string[];
  maxPrice: number;
  sort: ShopSort;
  view: ShopView;
}

export const DEFAULT_SHOP_STATE: ShopState = {
  q: "",
  dept: "",
  types: [],
  collections: [],
  avail: [],
  sizes: [],
  maxPrice: PRICE_MAX,
  sort: "featured",
  view: "grid",
};

const list = (v: string | null) =>
  (v ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

const SORT_VALUES = SHOP_SORTS.map((s) => s.value) as string[];

/** Read the shop state from a query string, ignoring anything unknown. */
export function parseShopState(search: string | URLSearchParams): ShopState {
  const p = typeof search === "string" ? new URLSearchParams(search) : search;
  const dept = p.get("category") ?? "";
  const max = Number(p.get("max"));
  const sort = p.get("sort") ?? "";
  return {
    q: (p.get("q") ?? "").slice(0, 100),
    dept: SM_DEPARTMENTS.some((d) => d.value === dept) ? dept : "",
    types: list(p.get("type")).filter((t) => SM_PRODUCT_TYPES.some((x) => x.value === t)),
    collections: list(p.get("collection")).filter((c) => SM_COLLECTIONS.some((x) => x.value === c)),
    avail: list(p.get("avail")).filter((a) => a === "instock" || a === "soldout"),
    sizes: list(p.get("size")).slice(0, 20),
    maxPrice: Number.isFinite(max) && max >= PRICE_MIN && max < PRICE_MAX ? max : PRICE_MAX,
    sort: (SORT_VALUES.includes(sort) ? sort : "featured") as ShopSort,
    view: p.get("view") === "list" ? "list" : "grid",
  };
}

/** Write the shop state as a query string (defaults left out), "" when nothing is set. */
export function shopStateToQuery(s: ShopState): string {
  const p = new URLSearchParams();
  if (s.q.trim()) p.set("q", s.q.trim());
  if (s.dept) p.set("category", s.dept);
  if (s.types.length) p.set("type", s.types.join(","));
  if (s.collections.length) p.set("collection", s.collections.join(","));
  if (s.avail.length) p.set("avail", s.avail.join(","));
  if (s.sizes.length) p.set("size", s.sizes.join(","));
  if (s.maxPrice < PRICE_MAX) p.set("max", String(s.maxPrice));
  if (s.sort !== "featured") p.set("sort", s.sort);
  if (s.view !== "grid") p.set("view", s.view);
  const qs = p.toString();
  return qs ? `?${qs}` : "";
}

/** Collection bucket for a product (explicit cat wins), as lib/sm-api categoryOf. */
function collectionOf(p: SMProduct): string {
  if (p.cat) return p.cat;
  const c = (p.collection || "").toLowerCase();
  if (c.includes("drop")) return "drop002";
  if (c.includes("access")) return "access";
  return "core";
}

/** Does a product match the search words? Every word must appear somewhere. */
export function matchesSearch(p: SMProduct, q: string): boolean {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = [p.name, p.collection, typeLabel(p.type), deptLabel(deptOfType(p.type))]
    .join(" ")
    .toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Apply search, department, filters and sort to a product list. */
export function applyShop(products: SMProduct[], s: ShopState): SMProduct[] {
  const out = products.filter((p) => {
    if (!matchesSearch(p, s.q)) return false;
    if (s.dept && deptOfType(p.type) !== s.dept) return false;
    if (s.types.length && !s.types.includes(p.type ?? "")) return false;
    if (s.collections.length && !s.collections.includes(collectionOf(p))) return false;
    if (s.avail.includes("instock") && p.soldOut) return false;
    if (s.avail.includes("soldout") && !p.soldOut) return false;
    if (s.sizes.length && !(p.sizes ?? []).some((z) => s.sizes.includes(z))) return false;
    if (p.price > s.maxPrice) return false;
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

/** How many filters are switched on (search and sort don't count). */
export function activeFilterCount(s: ShopState): number {
  return (
    s.types.length +
    s.collections.length +
    s.avail.length +
    s.sizes.length +
    (s.maxPrice < PRICE_MAX ? 1 : 0)
  );
}
