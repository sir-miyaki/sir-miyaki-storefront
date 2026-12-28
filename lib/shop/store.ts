// Loads a store for its public storefront by the slug in the address.
import { cache } from "react";
import type { Prisma, Store } from "@prisma/client";
import { planEnded } from "@/lib/billing";
import { prisma } from "@/lib/db";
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
  stock: true,
  createdAt: true,
  sizes: { select: { label: true, stock: true }, orderBy: [{ sortOrder: "asc" }, { label: "asc" }] },
} satisfies Prisma.StoreProductSelect;

export interface PublicSize {
  label: string;
  stock: number;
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
  stock: number;
  createdAt: Date;
  /** Sizes in picker order; empty for a product sold without sizes. */
  sizes: PublicSize[];
}

/**
 * One active product of a store by its slug, or null. Cached for the request,
 * so the product page's not-found check and the page share one read.
 */
export const activeProduct = cache(async (storeId: string, slug: string): Promise<PublicProduct | null> => {
  return prisma.storeProduct.findFirst({
    where: { storeId, slug, active: true },
    select: PUBLIC_PRODUCT_SELECT,
  });
});

/**
 * A store's active products in shelf order. Cached for the request, so the
 * store layout and the page under it share one read instead of the page
 * waiting on a second database round trip before it can draw.
 */
export const activeProducts = cache(async (storeId: string): Promise<PublicProduct[]> => {
  return prisma.storeProduct.findMany({
    where: { storeId, active: true },
    select: PUBLIC_PRODUCT_SELECT,
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
  });
});

/** Decodes a route param once, returning null for anything malformed. */
export function decodeParam(value: string): string | null {
  try {
    const v = decodeURIComponent(value);
    return v.length > 0 && v.length <= 80 ? v : null;
  } catch {
    return null;
  }
}
