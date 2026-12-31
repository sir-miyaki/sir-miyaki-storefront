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
  heroCard?: { kind: "slot"; link: string } | { kind: "phone"; link: string; note: string };
  /** The category the menu and the hero's first button lead to, by name
   *  (PH-home's "Charging"); the first category when left out. */
  firstCategory?: string;
  /** PH-*: the pick-your-phone filter. "{phone}" in these words stands for
   *  the phone being shopped for. */
  phones?: { collectionTitle: string; filterLabel: string };
  /** The note box above a category's toolbar (PT-shop). */
  shopBox?: { icon: string; title: string; text: string };
  /** The product page's words (PT-product); HD-product's when left out. */
  product?: ShelfProductLook;
  /** The bag's words (PT-bag, PH-bag): the delivery row's label, the rows'
   *  short names and PT-bag's "R95 each." */
  bag?: { timeLabel: string; shortNames: boolean; eachLine: boolean };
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
  /** PH-product's first row, the phones it fits ("Phones it fits"). */
  fitTitle?: string;
  /** The sizes drawn as a list of radios under this legend ("Bag size"). */
  sizeLegend?: string;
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
    bag: { timeLabel: "Delivery", shortNames: true, eachLine: true },
    buyAgain: { placeholder: "Food, treats, toys…" },
  },
  "Phone accessories": {
    heroKicker: "Phone accessories",
    heroPrimary: "Shop what fits",
    heroSecondary: { label: "Add your phone", path: "phones" },
    heroCard: { kind: "phone", link: "Change phone", note: "Tell us your phone once and the shop only shows cases and screen guards that fit it." },
    firstCategory: "Charging",
    special: { menu: "My phones", footer: "My phones", path: "phones" },
    collectionTitle: "Fits your phone",
    sortLabel: "Most popular",
    sort: "popular",
    filterLabel: "Fits your phone",
    note: "Showing what fits your phone",
    list: { kicker: "New cases", title: "Know when new cases land", text: "One email when cases for your phone arrive, and nothing else." },
    phones: { collectionTitle: "Fits your {phone}", filterLabel: "Fits {phone}" },
    shopBox: {
      icon: "filter_alt",
      title: "Everything here fits your phone",
      text: "Chargers and cables fit any USB-C phone. In Cases and Screen guards you only see the ones made for {phone}.",
    },
    product: {
      fitTitle: "Phones it fits",
      specsTitle: "Details",
      madeOfTitle: "Made of",
      careTitle: "Returns",
      sellOut: false,
      relatedKicker: "Goes with it",
      relatedTitle: "Charge it too",
    },
    bag: { timeLabel: "Delivery", shortNames: false, eachLine: false },
  },
};

/** A look's words with the phone being shopped for in place of "{phone}". */
export function withPhone(words: string, phone: string): string {
  return words.split("{phone}").join(phone || "your phone");
}

/** The look for a Categories kind, or null for any other kind. */
export function shelfLook(kind: string | null | undefined): ShelfLook | null {
  if (!isCategoryShelfKind(kind)) return null;
  return SHELF_LOOKS[kind!.trim()] ?? null;
}
