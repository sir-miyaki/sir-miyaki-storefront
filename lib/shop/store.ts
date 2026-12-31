// Loads a store for its public storefront by the slug in the address.
import { cache } from "react";
import type { Prisma, Store } from "@prisma/client";
import { planEnded } from "@/lib/billing";
import { prisma } from "@/lib/db";
import { planInForce } from "@/lib/plan-change-words";
import { slugProblem } from "@/lib/routes";

/** The store (with its plan) or null when the slug can't be a store, none
 *  exists, or it is still in sign-up (status "setup", lib/signup.ts): shoppers
 *  never see a store before its owner has named it. */
export const loadStore = cache(async (slug: string) => {
  if (typeof slug !== "string" || slugProblem(slug) !== null) return null;
  const store = await prisma.store.findUnique({ where: { slug }, include: { subscription: true } });
  return store && store.status !== "setup" ? store : null;
});

/** Whether a store's pages (and its logo) show: not in sign-up, not on hold,
 *  and its plan hasn't run out. */
export function storefrontShows(store: Pick<Store, "status"> & { subscription: Parameters<typeof planEnded>[0] }, now = new Date()): boolean {
  if (store.status === "setup" || store.status === "on_hold") return false;
  return !(store.status === "open" && planEnded(store.subscription, now));
}

export type StorefrontStore = NonNullable<Awaited<ReturnType<typeof loadStore>>>;

/** Fields a shopper may see of a product (safe to pass to client components). */
export const PUBLIC_PRODUCT_SELECT = {
  id: true,
  slug: true,
  name: true,
  priceCents: true,
  compareAtCents: true,
  imageUrl: true,
  hoverImageUrl: true,
  galleryUrls: true,
  tag: true,
  description: true,
  category: true,
  // Grocery aisles and the price per kilo line (step 6).
  categoryId: true,
  subCategoryId: true,
  soldBy: true,
  unitAmount: true,
  unitApprox: true,
  featured: true,
  // A Categories store's card line and light label (step 16).
  cardLine: true,
  badge: true,
  // A Categories store's product page (step 16, HD-product).
  specs: true,
  madeOf: true,
  care: true,
  deliveryLine: true,
  sizeDrawing: true,
  goesWith: true,
  stock: true,
  createdAt: true,
  sizes: { select: { label: true, stock: true, priceCents: true, detail: true, grams: true }, orderBy: [{ sortOrder: "asc" }, { label: "asc" }] },
  // HD-product's swatches and HD-bag's big items and lines (step 16).
  colours: { select: { name: true, hex: true, stock: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] },
  bigItem: true,
  shortName: true,
  bagLine: true,
  // The gift stores' products (step 16, GF-* and TY-*).
  pdpKicker: true,
  optionLabel: true,
  personaliseLabel: true,
  personaliseMax: true,
  personaliseNote: true,
  personaliseDrawing: true,
  makeDays: true,
  pdpTags: true,
  warningTitle: true,
  warningText: true,
  smallParts: true,
  bagNote: true,
  similarSlug: true,
  likes: true,
  ageMin: true,
  // PT-product's pack weight, words and reorder reminder (step 16).
  packGrams: true,
  pageKicker: true,
  crumbName: true,
  suits: true,
  remindWeeks: true,
  // PH-product's phones (step 16).
  fits: true,
  fitNote: true,
  fitRows: true,
} satisfies Prisma.StoreProductSelect;

export interface PublicSize {
  label: string;
  stock: number;
  /** This size's own price; null uses the product's (step 16). */
  priceCents: number | null;
  /** "H 22 cm" after the label on the size button; "" for none. */
  detail: string;
  /** The bag size's weight in grams (PT-bag), or null. */
  grams: number | null;
}

export interface PublicProduct {
  id: string;
  slug: string;
  name: string;
  priceCents: number;
  compareAtCents: number | null;
  imageUrl: string | null;
  hoverImageUrl: string | null;
  galleryUrls: string[];
  tag: string;
  description: string;
  category: string;
  /** The aisle or category it sits in, and its sub-aisle (step 5). */
  categoryId: string | null;
  subCategoryId: string | null;
  /** "each", "kilo" or "litre", and how much one buys (lib/shop/unit-line.ts). */
  soldBy: string;
  unitAmount: number | null;
  unitApprox: boolean;
  /** Shown under Popular this week on a Grocery home page. */
  featured: boolean;
  /** A Categories store's card line and light label (step 16, HD-home). */
  cardLine: string;
  badge: string;
  /** HD-product's Size and weight rows ("Height|32 cm"), Made of, Care, the
   *  delivery box's line and its size drawing ("vase" or ""). */
  specs: string[];
  madeOf: string;
  care: string;
  deliveryLine: string;
  sizeDrawing: string;
  /** "Goes with" by slug, in order (HD-product). */
  goesWith: string[];
  stock: number;
  createdAt: Date;
  /** Sizes in picker order; empty for a product sold without sizes. */
  sizes: PublicSize[];
  /** Colours in picker order (step 16, HD-product); empty for none. */
  colours: { name: string; hex: string; stock: number | null }[];
  /** HD-bag: a big item, the summary's short name and the bag line. */
  bigItem: boolean;
  shortName: string;
  bagLine: string;
  /** The gift stores (step 16, GF-product, TY-product): the line over the
   *  name, the picker's heading, the name a shopper adds (label, most
   *  letters, note, drawing), the days to make it (null: ready to send), the
   *  labels under the text, the warning box, small parts, the bag's line, the
   *  product to swap for when sold out, the finder's likes and the youngest age. */
  pdpKicker: string;
  optionLabel: string;
  personaliseLabel: string;
  personaliseMax: number;
  personaliseNote: string;
  personaliseDrawing: string;
  makeDays: number | null;
  pdpTags: string[];
  warningTitle: string;
  warningText: string;
  smallParts: boolean;
  bagNote: string;
  similarSlug: string;
  likes: string[];
  ageMin: number | null;
  /** PT-product: one pack's grams (price per kg), the page's kicker and crumb
   *  words, the paw line and a reorder reminder's weeks. */
  packGrams: number | null;
  pageKicker: string;
  crumbName: string;
  suits: string;
  remindWeeks: number | null;
  /** PH-product: the phones it is made for, its line for any phone and the
   *  "Phones it fits" rows. */
  fits: string[];
  fitNote: string;
  fitRows: string[];
}

/**
 * How many products a store shows: its plan's product limit (the plan in
 * force today, lib/plan-change-words.ts). After a move to a smaller plan the
 * products over the limit are hidden, not deleted (FG-confirm): the store
 * shows the first ones in shelf order. Null means no limit.
 */
export const shownProductLimit = cache(async (storeId: string): Promise<number | null> => {
  const sub = await prisma.storeSubscription.findUnique({ where: { storeId }, select: { plan: true, nextPlan: true, nextPlanFrom: true } });
  return planInForce(sub).productLimit;
});

/**
 * A store's active products in shelf order, up to its plan's limit. Cached
 * for the request, so the store layout and the page under it share one read
 * instead of the page waiting on a second database round trip before it can
 * draw.
 */
export const activeProducts = cache(async (storeId: string): Promise<PublicProduct[]> => {
  const limit = await shownProductLimit(storeId);
  return prisma.storeProduct.findMany({
    where: { storeId, active: true },
    select: PUBLIC_PRODUCT_SELECT,
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    ...(limit === null ? {} : { take: limit }),
  });
});

/**
 * One active product of a store by its slug, or null, also when the plan's
 * limit hides it. Cached for the request, so the product page's not-found
 * check and the page share one read.
 */
export const activeProduct = cache(async (storeId: string, slug: string): Promise<PublicProduct | null> => {
  const limit = await shownProductLimit(storeId);
  if (limit !== null) return (await activeProducts(storeId)).find((p) => p.slug === slug) ?? null;
  return prisma.storeProduct.findFirst({
    where: { storeId, slug, active: true },
    select: PUBLIC_PRODUCT_SELECT,
  });
});

/** The ids of the products a store shows now (for checkout). */
export async function shownProductIds(storeId: string): Promise<Set<string> | null> {
  if ((await shownProductLimit(storeId)) === null) return null;
  return new Set((await activeProducts(storeId)).map((p) => p.id));
}

/** Decodes a route param once, returning null for anything malformed. */
export function decodeParam(value: string): string | null {
  try {
    const v = decodeURIComponent(value);
    return v.length > 0 && v.length <= 80 ? v : null;
  } catch {
    return null;
  }
}

/** A store's aisle (Grocery) or category, as shoppers see it. */
export interface PublicAisle {
  id: string;
  name: string;
  icon: string;
  showInBar: boolean;
  subs: { id: string; name: string }[];
}

/** A store's aisles or categories in the owner's order, with their sub-aisles.
 *  Cached for the request, so the layout's aisle bar and the page share it. */
export const storeAisles = cache(async (storeId: string): Promise<PublicAisle[]> =>
  prisma.storeCategory.findMany({
    where: { storeId },
    select: {
      id: true,
      name: true,
      icon: true,
      showInBar: true,
      subs: { select: { id: true, name: true }, orderBy: [{ sortOrder: "asc" }, { name: "asc" }] },
    },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
  }),
);
