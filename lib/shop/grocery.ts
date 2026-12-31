// A Grocery store's shopper pages (step 6, designs GA-home, GA-aisles,
// GA-aisle, GA-search and GR-search-none, approved): the words, counts, links,
// chips, sorting and search of the aisle pages. Pure and client-safe.
import { AISLE_KINDS } from "./wording";
import { cardKicker, unitLine, type UnitFields } from "./unit-line";
import { toSMProduct, type StoreItem, type ViewProduct } from "./view";
import { perKgCents, perKgLine } from "./pack";

/** True when a store's pages use the Grocery designs (GA-*). */
export function isGroceryKind(kind: string | null | undefined): boolean {
  return !!kind && AISLE_KINDS.includes(kind.trim());
}

/**
 * The store kinds that run on the Grocery template but say Categories (step
 * 16, the five new demo stores: HD-*, GF-*, PT-*, PH-*, TY-*). They share
 * every page the Grocery store has (bag, checkout, accounts, help pages),
 * with the words and the parts their own drawings draw. Food-only parts
 * (price per kilo, recipes, delivery times, swaps) stay with Grocery.
 */
// A kind joins this list when its store is built (lib/shop/shelf-looks.ts
// holds its words); until then it keeps the older store pages.
export const CATEGORY_SHELF_KINDS: readonly string[] = ["Home decor", "Handmade gifts", "Kids' toys", "Pet supplies", "Phone accessories"];

/** True when a store says Categories and runs on the Grocery template. */
export function isCategoryShelfKind(kind: string | null | undefined): boolean {
  return !!kind && CATEGORY_SHELF_KINDS.includes(kind.trim());
}

/** True when a store's pages run on the Grocery template: Grocery itself and
 *  the Categories kinds above. */
export function isShelfKind(kind: string | null | undefined): boolean {
  return isGroceryKind(kind) || isCategoryShelfKind(kind);
}

/** The kinds that book a delivery time (GN-slot): Grocery, and Pet supplies
 *  (step 16, PT-home's Next delivery card and PT-bag's Delivery row). */
export const SLOT_KINDS: readonly string[] = ["Pet supplies", "Phone accessories"];
export function usesSlots(kind: string | null | undefined): boolean {
  return isGroceryKind(kind) || (!!kind && SLOT_KINDS.includes(kind.trim()));
}

/** Where a template store's group pages live: /aisles on Grocery, /categories
 *  on every other kind. */
export type ShelfBase = "aisles" | "categories";
export function shelfBase(kind: string | null | undefined): ShelfBase {
  return isGroceryKind(kind) ? "aisles" : "categories";
}

export interface GroceryAisle {
  id: string;
  name: string;
  icon: string;
  showInBar: boolean;
  subs: { id: string; name: string }[];
}

export type GroceryProduct = ViewProduct &
  UnitFields & {
    categoryId: string | null;
    subCategoryId: string | null;
    featured: boolean;
    cardLine?: string;
    badge?: string;
    /** The toy store's youngest age, likes and small parts (step 16, TY-*). */
    ageMin?: number | null;
    likes?: string[];
    smallParts?: boolean;
    packGrams?: number | null;
    fits?: string[];
    fitNote?: string;
  };

/** A product on a Grocery card: its aisle and sub-aisle, and the line under its name. */
export type GroceryItem = StoreItem & {
  aisleId: string | null;
  subId: string | null;
  /** The label on a card and a home chip: the sub-aisle's name, else the
   *  aisle's, shortened where the drawings shorten it ("Veg"). */
  group: string;
  /** The sub-aisle's or aisle's own name, unshortened ("Vegetables"): search
   *  matches on it as well. */
  groupName: string;
  /** "Fruit · R180/kg". */
  kicker: string;
  featured: boolean;
  /** The toy store's filters and finder (step 16, TY-shop, TY-gift). */
  ageMin?: number | null;
  likes?: string[];
  smallParts?: boolean;
  /** PT-home's light line under the kicker ("R78.43 per kg"), or null. */
  note: string | null;
  /** The price of a kg in cents (PT-shop's "Price per kg" sort), or null. */
  perKgCents: number | null;
  /** PH-home: the phones it is made for (none: any phone) and its line for any phone. */
  fits: string[];
  fitNote: string;
};

/**
 * Where the GA drawings shorten a group's name on product cards and the home
 * chips: "Veg · R12.71/kg", "Veg (2)". The sub-aisle chips on GA-aisle keep the
 * full name ("Vegetables (2)"), so this applies to cards and home chips only.
 */
export const CARD_GROUP_LABELS: Readonly<Record<string, string>> = { Vegetables: "Veg" };

export const cardGroupLabel = (name: string) => CARD_GROUP_LABELS[name] ?? name;

export function groceryItem(p: GroceryProduct, aisles: GroceryAisle[]): GroceryItem {
  const aisle = aisles.find((a) => a.id === p.categoryId) ?? null;
  const sub = aisle?.subs.find((s) => s.id === p.subCategoryId) ?? null;
  const groupName = sub?.name ?? aisle?.name ?? (p.category.trim() || "Other");
  const group = cardGroupLabel(groupName);
  const card = toSMProduct(p);
  const badge = p.badge?.trim();
  if (badge) card.badge = badge;
  // TY-home's gift box: a light label and a was-price draw no "Sale" tag.
  if (badge && !p.tag.trim() && card.tag === "Sale") {
    delete card.tag;
    delete card.tagTone;
  }
  // A Categories store's own card line (HD-home); Grocery leaves it empty and
  // keeps the price per kilo line.
  const line = p.cardLine?.trim();
  // GF-home's last piece of its kind: "Only 1" (the other stores' cards say "Only 3 left").
  if (line && card.lowStock === 1) card.lowStockLabel = "Only 1";
  return {
    ...card,
    ...(p.ageMin !== undefined && p.ageMin !== null ? { ageMin: p.ageMin } : {}),
    ...(p.likes && p.likes.length > 0 ? { likes: p.likes } : {}),
    ...(p.smallParts ? { smallParts: true } : {}),
    aisleId: aisle?.id ?? null,
    subId: sub?.id ?? null,
    group,
    groupName,
    kicker: line || cardKicker(group, unitLine(p)),
    featured: p.featured,
    note: perKgLine(p.priceCents, p.packGrams),
    perKgCents: perKgCents(p.priceCents, p.packGrams),
    fits: p.fits ?? [],
    fitNote: p.fitNote ?? "",
  };
}

export const aislesHref = (slug: string, base: ShelfBase = "aisles") => `/${slug}/${base}`;
export const aisleHref = (slug: string, aisleId: string, subId?: string | null, base: ShelfBase = "aisles") =>
  `/${slug}/${base}/${encodeURIComponent(aisleId)}${subId ? `?sub=${encodeURIComponent(subId)}` : ""}`;

/** "5 items", "1 item": the kickers "Aisle · 5 items" and "Index · 6 items". */
export function itemCount(n: number): string {
  return `${n} ${n === 1 ? "item" : "items"}`;
}

/** An aisle tile's count. The demo's words are drawn ("5 items in the demo",
 *  "Empty in the demo"); a real store shows how many products it has. */
export function aisleTileCount(n: number, isDemo: boolean): string {
  if (isDemo) return n > 0 ? `${itemCount(n)} in the demo` : "Empty in the demo";
  return n === 1 ? "1 product" : `${n} products`;
}

/** How many of the items sit in each aisle, by aisle id. */
export function aisleCounts(items: Pick<GroceryItem, "aisleId">[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const i of items) if (i.aisleId) out.set(i.aisleId, (out.get(i.aisleId) ?? 0) + 1);
  return out;
}

export interface GroceryChip {
  label: string;
  href: string;
  on: boolean;
}

/** Popular this week's chips: All, then each group in first-seen order, with
 *  counts ("Fruit (2)"), each leading to its aisle (and sub-aisle). */
export function popularChips(slug: string, items: GroceryItem[], base: ShelfBase = "aisles"): GroceryChip[] {
  const chips: GroceryChip[] = [{ label: `All (${items.length})`, href: aislesHref(slug, base), on: true }];
  const seen = new Map<string, { n: number; href: string }>();
  for (const i of items) {
    const known = seen.get(i.group);
    if (known) known.n++;
    else seen.set(i.group, { n: 1, href: i.aisleId ? aisleHref(slug, i.aisleId, i.subId, base) : aislesHref(slug, base) });
  }
  for (const [group, { n, href }] of seen) chips.push({ label: `${group} (${n})`, href, on: false });
  return chips;
}

/** Popular this week: the products the owner ticked for it; with none ticked,
 *  every product in shelf order. */
export function popularItems(items: GroceryItem[]): GroceryItem[] {
  const ticked = items.filter((i) => i.featured);
  return ticked.length > 0 ? ticked : items;
}

/** The aisle page's Sort choices. "Most popular" keeps the owner's shelf order. */
export const AISLE_SORTS = [
  { value: "popular", label: "Most popular" },
  { value: "low", label: "Price, low to high" },
  { value: "high", label: "Price, high to low" },
] as const;
export type AisleSort = (typeof AISLE_SORTS)[number]["value"] | "newest" | "perkg";

/** The aisle page's Filter choices. */
export const AISLE_FILTERS = [
  { value: "all", label: "Everything" },
  { value: "sale", label: "On sale" },
  { value: "stock", label: "In stock" },
  { value: "sale-stock", label: "On sale, in stock" },
] as const;
/** The gift stores' extra choices (step 16, GF-shop's "under R300", TY-shop's "No small parts"). */
export const EXTRA_FILTERS = [
  { value: "under300", label: "Under R300" },
  { value: "nosmall", label: "No small parts" },
] as const;
export type AisleFilter = (typeof AISLE_FILTERS)[number]["value"] | (typeof EXTRA_FILTERS)[number]["value"];

export function sortAndFilter<T extends Pick<StoreItem, "price" | "compareAt" | "soldOut" | "createdAt"> & { smallParts?: boolean; perKgCents?: number | null }>(items: T[], sort: AisleSort, filter: AisleFilter): T[] {
  const sale = filter === "sale" || filter === "sale-stock";
  const stock = filter === "stock" || filter === "sale-stock";
  const out = items.filter(
    (i) =>
      (!sale || (i.compareAt ?? 0) > i.price) &&
      (!stock || !i.soldOut) &&
      (filter !== "under300" || i.price < 30_000) &&
      (filter !== "nosmall" || !i.smallParts),
  );
  if (sort === "low") return [...out].sort((a, b) => a.price - b.price);
  if (sort === "high") return [...out].sort((a, b) => b.price - a.price);
  // Newest first (HD-shop's "Newest"); ties keep the shelf order.
  if (sort === "newest") return [...out].sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  // Lowest price per kg first (PT-shop's "Price per kg"); what has no weight
  // keeps the shelf order after it.
  if (sort === "perkg") return [...out].sort((a, b) => (a.perKgCents ?? Number.MAX_SAFE_INTEGER) - (b.perKgCents ?? Number.MAX_SAFE_INTEGER));
  return out;
}

/** A Categories store's Sort choices: its own first choice (HD-shop's
 *  "Newest"), then the price orders. */
export function shelfSorts(first: { value: "newest" | "popular" | "perkg"; label: string }): { value: AisleSort; label: string }[] {
  // PT-shop's "Price per kg" keeps Most popular among the rest.
  return [first, ...AISLE_SORTS.filter((s) => s.value !== "popular" || first.value === "perkg")];
}

/** A Categories store's Filter choices: its own words for Everything
 *  (HD-shop's "Colour, material, size"), then the rest. */
export function shelfFilters(allLabel: string, extra: readonly (typeof EXTRA_FILTERS)[number]["value"][] = []): { value: AisleFilter; label: string }[] {
  const [all, ...rest] = AISLE_FILTERS;
  return [{ value: all.value, label: allLabel }, ...EXTRA_FILTERS.filter((f) => extra.includes(f.value)), ...rest];
}

/** The sub-aisle chips: All and each sub-aisle, with counts ("Fruit (3)"). */
export function subChips(slug: string, aisle: GroceryAisle, items: GroceryItem[], current: string | null, base: ShelfBase = "aisles"): GroceryChip[] {
  const inAisle = items.filter((i) => i.aisleId === aisle.id);
  return [
    { label: `All (${inAisle.length})`, href: aisleHref(slug, aisle.id, null, base), on: current === null },
    ...aisle.subs.map((s) => ({
      label: `${s.name} (${inAisle.filter((i) => i.subId === s.id).length})`,
      href: aisleHref(slug, aisle.id, s.id, base),
      on: current === s.id,
    })),
  ];
}

/** The longest search a shopper may type. */
export const SEARCH_MAX = 100;

/** Products whose name or group holds every word of the search, in shelf order. */
export function searchItems<T extends Pick<GroceryItem, "name" | "group"> & { groupName?: string }>(items: T[], q: string): T[] {
  const words = q.slice(0, SEARCH_MAX).toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  return items.filter((i) => {
    const hay = `${i.name} ${i.group} ${i.groupName ?? ""}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** "1 result", "0 results". */
export function resultCount(n: number): string {
  return `${n} ${n === 1 ? "result" : "results"}`;
}

/** GR-search-none's lines. */
export const NO_RESULTS = {
  title: (q: string) => `No results for “${q.trim()}”`,
  text: "Check the spelling, try a shorter word, or pick one of the popular searches above.",
  browse: "Browse everything in the shop",
};

/** The demo's Popular searches, as drawn. A real store has none yet (no screen
 *  draws where an owner would set them), so the row is left out there. */
export const DEMO_POPULAR_SEARCHES = ["Fruit box", "Potatoes", "Onions", "Rice", "Summer fruit box"];
