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
  /** PT-home's last chip ("Food (3)"): the shown products with a price per
   *  kg, to the category of this name. */
  foodChip?: string;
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
  /** The was-price before the price on the cards (TY-home); after it elsewhere. */
  wasFirst?: boolean;
  /** The gift stores' own parts (step 16, GF-* and TY-*); missing on Home decor. */
  gift?: GiftLook;
}

/** Where a gift store's link goes: its first category (with an age), a
 *  category by name, its gift page, or the checkout. */
export type ShelfTo = { first: true; age?: string } | { category: string } | { path: "gift" | "checkout" };

export interface GiftLook {
  /** Which gift page the store has: GF-gift's wrap and message, or TY-gift's finder. */
  page: "wrap" | "finder";
  /** The hero's second button ("Gift wrap and messages", "Gift finder"). */
  heroSecondary: string;
  /** The hero's card in place of Delivery (GF-home's Making time, TY-home's birthday card). */
  heroCard: { icon: string; kicker: string; title: string; text: string; link: { label: string; to: ShelfTo } };
  /** The band of three tiles (GF-home's "Find the right gift" under the
   *  collection; TY-home's "How old are they?" above it). Each tile shows the
   *  photo of the store's product with the slug in photo, as the drawing does;
   *  a store without that product, or with no photo for it, shows the plain
   *  raised tile. */
  band: { kicker: string; title: string; place: "before" | "after"; tiles: { title: string; note: string; to: ShelfTo; photo: string }[] };
  /** The home grid's chips: by the first part of each card's line (GF), or
   *  the age chips (TY). */
  chips: "cardLine" | "age";
  /** The shop page's box under the chips. */
  shopNote: { icon: string; title: string; text: string };
  /** TY-shop's Age chips over the box. */
  ageChips: boolean;
  /** The extra Filter choices after Everything. */
  filters: ("under300" | "nosmall")[];
  /** The product page's section under it: "Goes well with it" / "Make it a
   *  set"; "{tag}" stands for the product's label ("Also for age 3+"). */
  related: { kicker: string; title: string };
  /** GF-product's "Sending it as a gift?" box; TY-product's wrap tick. */
  pdpGift: "box" | "tick";
  /** The bag summary's link beside the arrival row ("Gift options", "Change"). */
  arrivalLink: { label: string; to: ShelfTo };
  /** GF-bag's wrap tick (with Send it ahead); TY-bag's Hide prices tick. */
  bagTick: "wrap" | "hide";
  /** The message field's words before "(up to N letters)". */
  messageLabel: string;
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
  "Handmade gifts": {
    heroKicker: "Handmade gifts",
    heroPrimary: "Shop the collection",
    special: { menu: "Gift wrap", footer: "Gift wrap and messages", path: "gift" },
    collectionTitle: "The collection",
    sortLabel: "Newest",
    sort: "newest",
    filterLabel: "Occasion, under R300",
    note: "Ready to send or made for you",
    list: { kicker: "The list", title: "New pieces first", text: "A message when new pieces are ready, and nothing else." },
    gift: {
      page: "wrap",
      heroSecondary: "Gift wrap and messages",
      heroCard: {
        icon: "schedule",
        kicker: "Making time",
        title: "Made to order",
        text: "Ready to send: 1 to 2 days. Personalised: 5 to 7 days. Every bag shows the day your gift arrives.",
        link: { label: "See what can go today", to: { first: true } },
      },
      band: {
        kicker: "Shop by need",
        title: "Find the right gift",
        place: "after",
        tiles: [
          { title: "Personalised", note: "Add a name", to: { category: "Personalised" }, photo: "embroidered-hoop-with-a-name" },
          { title: "Ready to send", note: "Leaves in 2 days", to: { first: true }, photo: "hand-poured-soy-candle" },
          { title: "Gift boxes", note: "Wrapped for you", to: { path: "gift" }, photo: "gift-box-candle-salts-straw-stars" },
        ],
      },
      chips: "cardLine",
      shopNote: {
        icon: "event",
        title: "Need it by a certain day?",
        text: "Ready to send pieces leave in 1 to 2 days. Personalised pieces take 5 to 7 days to make first.",
      },
      ageChips: false,
      filters: ["under300"],
      related: { kicker: "Goes well with it", title: "Make it a set" },
      pdpGift: "box",
      arrivalLink: { label: "Gift options", to: { path: "gift" } },
      bagTick: "wrap",
      messageLabel: "Your message",
    },
  },
  "Kids' toys": {
    heroKicker: "Kids' toys",
    heroPrimary: "Shop by age",
    special: { menu: "Gift finder", footer: "Gift finder", path: "gift" },
    collectionTitle: "Loved this month",
    sortLabel: "Most popular",
    sort: "popular",
    filterLabel: "No small parts, price",
    note: "Every toy shows its age",
    wasFirst: true,
    list: { kicker: "New toys", title: "Hear about new toys first", text: "One email when new toys arrive, and nothing else." },
    gift: {
      page: "finder",
      heroSecondary: "Gift finder",
      heroCard: {
        icon: "cake",
        kicker: "Shopping for a birthday?",
        title: "Find a gift by age",
        text: "Choose their age and budget, and we show toys that suit them, with gift wrap and a card.",
        link: { label: "Open the gift finder", to: { path: "gift" } },
      },
      band: {
        kicker: "Shop by age",
        title: "How old are they?",
        place: "before",
        tiles: [
          { title: "Babies", note: "Up to 1 year", to: { first: true, age: "0-1" }, photo: "soft-colour-blocks-24-pieces" },
          { title: "Toddlers", note: "1 to 3 years", to: { first: true, age: "1-3" }, photo: "safari-animals-and-blocks" },
          { title: "Little makers", note: "3 years and up", to: { first: true, age: "3-5" }, photo: "wooden-number-train" },
        ],
      },
      chips: "age",
      shopNote: {
        icon: "verified_user",
        title: "Every toy shows its age and safety notes",
        text: "Toys with small parts are marked, so you can leave them out for children under 3 with the No small parts filter.",
      },
      ageChips: true,
      filters: ["nosmall"],
      related: { kicker: "Also for {tag}", title: "Plays well with it" },
      pdpGift: "tick",
      arrivalLink: { label: "Change", to: { path: "checkout" } },
      bagTick: "hide",
      messageLabel: "Message for the card",
    },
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
    foodChip: "Food",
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

/** Where a gift store's link goes, as a path. A category it doesn't have, or
 *  a store with none, goes to All categories. */
export function shelfToHref(slug: string, to: ShelfTo, categories: readonly { id: string; name: string }[]): string {
  if ("path" in to) return `/${slug}/${to.path}`;
  const cat = "category" in to ? categories.find((c) => c.name === to.category) : categories[0];
  if (!cat) return `/${slug}/categories`;
  const href = `/${slug}/categories/${encodeURIComponent(cat.id)}`;
  return "first" in to && to.age ? `${href}?age=${encodeURIComponent(to.age)}` : href;
}
