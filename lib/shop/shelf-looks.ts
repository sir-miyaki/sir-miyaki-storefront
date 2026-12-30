// The words and links each Categories kind draws on the Grocery template
// (step 16, the five new demo stores, approved on canvas 2): its menu and
// footer link to its own page, the hero's kicker, the home grid's title, the
// shop page's Sort, Filter and note, and the list band. Pure and client-safe.
import { isCategoryShelfKind } from "./grocery";

export interface ShelfLink {
  label: string;
  /** The path after /<store>/, e.g. "sets". */
  path: string;
}

export interface ShelfLook {
  /** The kicker over the hero title ("Home decor"). */
  heroKicker: string;
  /** The hero's first button ("Shop the collection"). */
  heroPrimary: string;
  /** The store's own page in the menu ("Sets") and in the footer's Shop
   *  column ("Sets"; Handmade gifts says "Gift wrap and messages"). Null
   *  until that page is built. */
  special: { menu: string; footer: string; path: string } | null;
  /** The home grid's title ("The collection"). */
  collectionTitle: string;
  /** The shop page's Sort box, its first choice's words ("Newest"). */
  sortLabel: string;
  /** How that first choice orders the products. */
  sort: "newest" | "popular";
  /** The Filter box's words before anything is picked. */
  filterLabel: string;
  /** The line at the right of the shop page's toolbar. */
  note: string;
  /** The list band under the home page. */
  list: { kicker: string; title: string; text: string };
}

/** Each Categories kind's look, by kind. */
export const SHELF_LOOKS: Readonly<Record<string, ShelfLook>> = {
  "Home decor": {
    heroKicker: "Home decor",
    heroPrimary: "Shop the collection",
    special: { menu: "Sets", footer: "Sets", path: "sets" },
    collectionTitle: "The collection",
    sortLabel: "Newest",
    sort: "newest",
    filterLabel: "Colour, material, size",
    note: "Every card shows the size",
    list: { kicker: "The list", title: "New pieces first", text: "A message when new pieces arrive, and nothing else." },
  },
};

/** The look for a Categories kind, or null for any other kind. */
export function shelfLook(kind: string | null | undefined): ShelfLook | null {
  if (!isCategoryShelfKind(kind)) return null;
  return SHELF_LOOKS[kind!.trim()] ?? null;
}
