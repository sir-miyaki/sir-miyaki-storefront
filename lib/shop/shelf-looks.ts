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
   *  collection; TY-home's "How old are they?" above it). No photos are
   *  served for them yet: each shows the plain raised tile. */
  band: { kicker: string; title: string; place: "before" | "after"; tiles: { title: string; note: string; to: ShelfTo }[] };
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
          { title: "Personalised", note: "Add a name", to: { category: "Personalised" } },
          { title: "Ready to send", note: "Leaves in 2 days", to: { first: true } },
          { title: "Gift boxes", note: "Wrapped for you", to: { path: "gift" } },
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
          { title: "Babies", note: "Up to 1 year", to: { first: true, age: "0-1" } },
          { title: "Toddlers", note: "1 to 3 years", to: { first: true, age: "1-3" } },
          { title: "Little makers", note: "3 years and up", to: { first: true, age: "3-5" } },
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
};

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
