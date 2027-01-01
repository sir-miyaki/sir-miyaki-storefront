// Sets of products that go together on a Categories store (step 16, designs
// HD-home's "Goes together" band and HD-set, approved): their links, piece
// counts and totals. Pure and client-safe.
import { formatRand } from "@/lib/plans";
import type { GroceryItem } from "./grocery";

export interface ShelfSetItem {
  item: GroceryItem;
  /** The line under the piece's name on the set page. */
  detail: string;
}

export interface ShelfSet {
  slug: string;
  name: string;
  teaser: string;
  description: string;
  deliveryTitle: string;
  deliveryText: string;
  /** The set's photo (a safe address), or null for the plain raised card. */
  image: string | null;
  /** The set's pieces that the store still shows, in the set's order. */
  items: ShelfSetItem[];
}

export const setsHref = (slug: string) => `/${slug}/sets`;
export const setHref = (slug: string, setSlug: string) => `/${slug}/sets/${encodeURIComponent(setSlug)}`;

/** "1 piece", "4 pieces". */
export function pieceCount(n: number): string {
  return `${n} ${n === 1 ? "piece" : "pieces"}`;
}

/** What the set's pieces cost together, each at today's price. */
export function setTotal(set: Pick<ShelfSet, "items">): number {
  return set.items.reduce((sum, i) => sum + i.item.price, 0);
}

/** HD-home's line under the band's text: "4 pieces · R5,455". */
export function setPieces(set: Pick<ShelfSet, "items">): string {
  return `${pieceCount(set.items.length)} · ${formatRand(setTotal(set))}`;
}

/** The set page's button: "Add all 4 to bag" ("Add it to bag" for one). */
export function addAllLabel(n: number): string {
  return n === 1 ? "Add it to bag" : `Add all ${n} to bag`;
}

/** HD-home's and HD-product's link to a set: "See the reading corner set". */
export function seeSetLabel(name: string): string {
  return `See the ${name.replace(/^the /i, "")} set`;
}
