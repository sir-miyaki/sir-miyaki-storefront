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
  sort: "newest" | "popular" | "perkg";
  /** The Filter box's words before anything is picked. */
  filterLabel: string;
  /** The line at the right of the shop page's toolbar. */
  note: string;
  /** The list band under the home page. */
  list: { kicker: string; title: string; text: string };
  /** The hero's second button; All categories when left out (HD-home). */
  heroSecondary?: { label: string; path: string };
  /** The hero card: HD-home's Delivery card, or PT-home's Next delivery
   *  card (the store's next delivery time, its order-by line and a link to
   *  the first category). */
  heroCard?: { kind: "slot"; link: string };
  /** The note box above a category's toolbar (PT-shop). */
  shopBox?: { icon: string; title: string; text: string };
  /** The product page's words (PT-product); HD-product's when left out. */
  product?: ShelfProductLook;
  /** The bag's words (PT-bag): the delivery row's label and the rows'
   *  short names. */
  bag?: { timeLabel: string; shortNames: boolean };
  /** Buy again (PT-buyagain): the search box's example words; the tabs
   *  group by category. */
  buyAgain?: { placeholder: string };
}

/** A Categories kind's own product page words (PT-product). */
export interface ShelfProductLook {
  /** The accordion titles for the specs rows, madeOf and care. */
  specsTitle: string;
  madeOfTitle: string;
  careTitle: string;
  /** The sizes drawn as a list of radios under this legend ("Bag size"). */
  sizeLegend: string;
  /** "If this size sells out" and "Remind me to reorder". */
  sellOut: boolean;
  /** The section under the page. */
  relatedKicker: string;
  relatedTitle: string;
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
  "Pet supplies": {
    heroKicker: "Pet supplies",
    heroPrimary: "Shop for your dog",
    heroSecondary: { label: "Buy again", path: "buy-again" },
    heroCard: { kind: "slot", link: "Shop for tomorrow" },
    special: { menu: "Buy again", footer: "Buy again", path: "buy-again" },
    collectionTitle: "Most bought this month",
    sortLabel: "Price per kg",
    sort: "perkg",
    filterLabel: "Size, life stage",
    note: "Food shows its price per kg",
    list: { kicker: "Reorder reminders", title: "Never run out of food", text: "We email you when a bag should be nearly empty. Nothing is charged by itself." },
    shopBox: {
      icon: "pets",
      title: "Tell us about your pet once",
      text: "Add your dog or cat in your account and the shop shows the right size and life stage first. You can skip this.",
    },
    product: {
      specsTitle: "Feeding guide, grams a day",
      madeOfTitle: "Ingredients",
      careTitle: "Returns",
      sizeLegend: "Bag size",
      sellOut: true,
      relatedKicker: "Often bought with it",
      relatedTitle: "For the same dog",
    },
    bag: { timeLabel: "Delivery", shortNames: true },
    buyAgain: { placeholder: "Food, treats, toys…" },
  },
};

/** The look for a Categories kind, or null for any other kind. */
export function shelfLook(kind: string | null | undefined): ShelfLook | null {
  if (!isCategoryShelfKind(kind)) return null;
  return SHELF_LOOKS[kind!.trim()] ?? null;
}
