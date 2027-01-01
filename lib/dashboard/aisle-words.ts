// The words and icon choices of the owner's Aisles screens (Grocery) and
// Categories screens (every other store): designs CT-list, CT-edit, CT-saved,
// CT-product and CT-list-categories, approved, phone and computer. Grocery
// lines are copied word for word from the drawings; other stores read them
// with Categories in place of Aisles, as the approved grid spec says ("read
// Aisles as Categories, aisle as category, sub-aisle as sub-category").
// Pure module: safe in client components.
import { groupWords, type GroupWords } from "@/lib/shop/wording";

export interface AisleWords {
  /** "Aisles" / "Categories": back link, page title. */
  plural: string;
  /** "Aisle" / "Category": the panel title on CT-edit. */
  single: string;
  /** "Products · Aisles". */
  kick: string;
  /** CT-list's line under the title. */
  lead: string;
  /** CT-list-move (approved 29 Dec): the line once the list has rows with arrows. */
  leadArrows: string;
  /** "8 aisles", "1 category". */
  count: (n: number) => string;
  /** "Add an aisle" / "Add a category". */
  add: string;
  /** "Your aisles". */
  yours: string;
  /** "5 aisles have no products yet. …"; null when every group has products. */
  empty: (n: number) => string | null;
  /** "Sub-aisles" / "Sub-categories". */
  subs: string;
  /** "Sub-aisle" / "Sub-category": the field on CT-product. */
  sub: string;
  /** "Show this aisle in my store’s aisle bar". */
  showInBar: string;
  /** "Products in this aisle". */
  productsTitle: string;
  /** "Tick a product to put it in this aisle. A product sits in one aisle." */
  productsLead: string;
  /** "Save aisle". */
  save: string;
  /** "Fruit & veg saved. Shoppers see it in your aisle bar with 5 products." */
  saved: (name: string, products: number, inBar: boolean) => string;
  /** CT-new's title: "New aisle". */
  newTitle: string;
  /** CT-new's name box hint: "Like Fruit & veg". */
  namePlaceholder: string;
  /** CT-error's banner title: "The aisle wasn’t saved". */
  notSaved: string;
  /** CT-saved-hidden's row tag: "Not in the bar". */
  notInBar: string;
  /** CT-empty: "No aisles yet" and its line. */
  emptyTitle: string;
  emptyLead: string;
  /** CT-edit's button and CT-delete's: "Delete aisle". */
  delete: string;
  /** CT-delete's title: "Delete Fruit & veg?". */
  deleteTitle: (name: string) => string;
  /** CT-delete's line. */
  deleteLead: (products: number) => string;
  /** CT-product's empty choice (approved 28 Dec): "No aisle". */
  none: string;
}

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** "5 products", "1 product". */
export function productCount(n: number): string {
  return `${n} ${n === 1 ? "product" : "products"}`;
}

export function aisleWords(kind: string | null | undefined): AisleWords {
  const w: GroupWords = groupWords(kind);
  const aisles = w.plural.toLowerCase();
  const isAisles = w.one === "aisle";
  return {
    plural: w.plural,
    single: w.kicker,
    kick: `Products · ${w.plural}`,
    leadArrows: `Your ${aisles} show in the bar under your store’s menu, in this order. Drag, or use the arrows, to change the order.${isAisles ? " Other store kinds call these categories." : ""}`,
    lead: `Your ${aisles} show in the bar under your store’s menu, in this order. Drag to change the order.${isAisles ? " Other store kinds call these categories." : ""}`,
    count: (n) => `${n} ${n === 1 ? w.one : aisles}`,
    add: `Add ${isAisles ? "an" : "a"} ${w.one}`,
    yours: `Your ${aisles}`,
    empty: (n) =>
      n <= 0
        ? null
        : n === 1
          ? `1 ${w.one} has no products yet. It still shows in your store, with a note that more is coming.`
          : `${n} ${aisles} have no products yet. They still show in your store, with a note that more is coming.`,
    subs: isAisles ? "Sub-aisles" : "Sub-categories",
    sub: cap(w.sub),
    showInBar: `Show this ${w.one} in my store’s ${w.one} bar`,
    productsTitle: `Products in this ${w.one}`,
    productsLead: `Tick a product to put it in this ${w.one}. A product sits in one ${w.one}.`,
    save: `Save ${w.one}`,
    saved: (name, products, inBar) =>
      inBar
        ? `${name} saved. Shoppers see it in your ${w.one} bar with ${productCount(products)}.`
        : `${name} saved. It’s hidden from your ${w.one} bar, so shoppers won’t see it there. Its products still show in your store.`,
    newTitle: `New ${w.one}`,
    namePlaceholder: "Like Fruit & veg",
    notSaved: `The ${w.one} wasn’t saved`,
    notInBar: "Not in the bar",
    emptyTitle: `No ${aisles} yet`,
    emptyLead: `Add your first ${w.one}, like Fruit & veg. Shoppers see your ${aisles} in the bar under your store’s menu.`,
    delete: `Delete ${w.one}`,
    deleteTitle: (name) => `Delete ${name}?`,
    deleteLead: (n) =>
      `It comes off your ${w.one} bar straight away. Its ${productCount(n)} ${n === 1 ? "stays" : "stay"} in your store without ${isAisles ? "an" : "a"} ${w.one}, until you put ${n === 1 ? "it" : "them"} in another one. You can hide it from the bar instead.`,
    none: `No ${w.one}`,
  };
}

/** Every icon an aisle or category may use (all listed in app/fonts.ts). */
export const GROUP_ICONS = [
  "category",
  "nutrition",
  "eco",
  "spa",
  "local_florist",
  "egg",
  "bakery_dining",
  "set_meal",
  "grocery",
  "local_drink",
  "ac_unit",
  "cleaning_services",
  "cookie",
  "apparel",
  "straighten",
  "checkroom",
  "face",
  "shopping_bag",
  // The Home decor demo's categories (step 16, HD-home).
  "chair",
  "bed",
  "restaurant",
  "bathtub",
  "lightbulb",
  "potted_plant",
  "texture",
  "image",
  // The gift stores' categories (step 16, GF-home, TY-home).
  "home",
  "edit",
  "coffee",
  "brush",
  "carpenter",
  "redeem",
  "mail",
  "toys",
  "pets",
  "widgets",
  "train",
  "extension",
  "theater_comedy",
  "child_care",
  // The Pet supplies demo's categories (step 16, PT-home).
  "sound_detection_dog_barking",
  "directions_walk",
  "content_cut",
  // The Phone accessories demo's categories (step 16, PH-home).
  "smartphone",
  "shield",
  "bolt",
  "cable",
  "battery_charging_full",
  "headphones",
  "directions_car",
  "watch",
] as const;

/** CT-new's twelve icon choices, in the drawn order. */
export const NEW_ICONS: GroupIcon[] = [
  "nutrition",
  "egg",
  "bakery_dining",
  "set_meal",
  "grocery",
  "local_drink",
  "ac_unit",
  "cleaning_services",
  "eco",
  "spa",
  "local_florist",
  "cookie",
];

export type GroupIcon = (typeof GROUP_ICONS)[number];

export function isGroupIcon(name: string): name is GroupIcon {
  return (GROUP_ICONS as readonly string[]).includes(name);
}

/** Icons that sit together, as CT-edit draws Fruit & veg's four. */
const RELATED: Partial<Record<GroupIcon, GroupIcon[]>> = {
  nutrition: ["eco", "spa", "local_florist"],
};

/** The four icon choices on CT-edit: the current icon first, then its
 *  neighbours, then the rest of the list in order. */
export function iconChoices(current: string): GroupIcon[] {
  const first: GroupIcon = isGroupIcon(current) ? current : "category";
  const out: GroupIcon[] = [first];
  for (const i of [...(RELATED[first] ?? []), ...GROUP_ICONS]) {
    if (out.length >= 4) break;
    if (!out.includes(i)) out.push(i);
  }
  return out;
}
