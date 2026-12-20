// The words a store uses for its product groups. Grocery stores say Aisles;
// every other store says Categories (designs CT-list and CT-list-categories,
// approved 20 Dec; Tshepo: "You can keep aisles on groceries" and "Make them
// categories of others"). Pure module.

export interface GroupWords {
  /** "Aisles" or "Categories": menu link, page title, owner tab. */
  plural: string;
  /** "aisle" or "category" inside a sentence. */
  one: string;
  /** "All aisles" or "All categories": first link on the bar. */
  all: string;
  /** "Shop by aisle" or "Shop by category": the home page row. */
  shopBy: string;
  /** "Aisle" or "Category": the kicker over a group page ("Aisle · 5 items"). */
  kicker: string;
  /** "sub-aisle" or "sub-category". */
  sub: string;
}

const AISLES: GroupWords = {
  plural: "Aisles",
  one: "aisle",
  all: "All aisles",
  shopBy: "Shop by aisle",
  kicker: "Aisle",
  sub: "sub-aisle",
};

const CATEGORIES: GroupWords = {
  plural: "Categories",
  one: "category",
  all: "All categories",
  shopBy: "Shop by category",
  kicker: "Category",
  sub: "sub-category",
};

/** Store kinds that say Aisles. Every other kind says Categories. */
export const AISLE_KINDS: readonly string[] = ["Grocery"];

export function groupWords(kind: string | null | undefined): GroupWords {
  return kind && AISLE_KINDS.includes(kind.trim()) ? AISLES : CATEGORIES;
}
