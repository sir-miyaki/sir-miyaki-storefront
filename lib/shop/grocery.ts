// A Grocery store's shopper pages (step 6, designs GA-home, GA-aisles,
// GA-aisle, GA-search and GR-search-none, approved): the words, counts, links,
// chips, sorting and search of the aisle pages. Pure and client-safe.
import { AISLE_KINDS } from "./wording";
import { cardKicker, unitLine, type UnitFields } from "./unit-line";
import { toSMProduct, type StoreItem, type ViewProduct } from "./view";

/** True when a store's pages use the Grocery designs (GA-*). */
export function isGroceryKind(kind: string | null | undefined): boolean {
  return !!kind && AISLE_KINDS.includes(kind.trim());
}

export interface GroceryAisle {
  id: string;
  name: string;
  icon: string;
  showInBar: boolean;
  subs: { id: string; name: string }[];
}

export type GroceryProduct = ViewProduct &
  UnitFields & { categoryId: string | null; subCategoryId: string | null; featured: boolean };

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
  return {
    ...toSMProduct(p),
    aisleId: aisle?.id ?? null,
    subId: sub?.id ?? null,
    group,
    groupName,
    kicker: cardKicker(group, unitLine(p)),
    featured: p.featured,
  };
}

export const aislesHref = (slug: string) => `/${slug}/aisles`;
export const aisleHref = (slug: string, aisleId: string, subId?: string | null) =>
  `/${slug}/aisles/${encodeURIComponent(aisleId)}${subId ? `?sub=${encodeURIComponent(subId)}` : ""}`;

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
export function popularChips(slug: string, items: GroceryItem[]): GroceryChip[] {
  const chips: GroceryChip[] = [{ label: `All (${items.length})`, href: aislesHref(slug), on: true }];
  const seen = new Map<string, { n: number; href: string }>();
  for (const i of items) {
    const known = seen.get(i.group);
    if (known) known.n++;
    else seen.set(i.group, { n: 1, href: i.aisleId ? aisleHref(slug, i.aisleId, i.subId) : aislesHref(slug) });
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
export type AisleSort = (typeof AISLE_SORTS)[number]["value"];

/** The aisle page's Filter choices. */
export const AISLE_FILTERS = [
  { value: "all", label: "Everything" },
  { value: "sale", label: "On sale" },
  { value: "stock", label: "In stock" },
  { value: "sale-stock", label: "On sale, in stock" },
] as const;
export type AisleFilter = (typeof AISLE_FILTERS)[number]["value"];

export function sortAndFilter<T extends Pick<StoreItem, "price" | "compareAt" | "soldOut">>(items: T[], sort: AisleSort, filter: AisleFilter): T[] {
  const sale = filter === "sale" || filter === "sale-stock";
  const stock = filter === "stock" || filter === "sale-stock";
  const out = items.filter((i) => (!sale || (i.compareAt ?? 0) > i.price) && (!stock || !i.soldOut));
  if (sort === "low") return [...out].sort((a, b) => a.price - b.price);
  if (sort === "high") return [...out].sort((a, b) => b.price - a.price);
  return out;
}

/** The sub-aisle chips: All and each sub-aisle, with counts ("Fruit (3)"). */
export function subChips(slug: string, aisle: GroceryAisle, items: GroceryItem[], current: string | null): GroceryChip[] {
  const inAisle = items.filter((i) => i.aisleId === aisle.id);
  return [
    { label: `All (${inAisle.length})`, href: aisleHref(slug, aisle.id), on: current === null },
    ...aisle.subs.map((s) => ({
      label: `${s.name} (${inAisle.filter((i) => i.subId === s.id).length})`,
      href: aisleHref(slug, aisle.id, s.id),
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
