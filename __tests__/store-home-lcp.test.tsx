// The store home's first picture loads first (fix/store-home-lcp): the hero
// <img> is never lazy and asks for high priority, the store layout preloads
// exactly that file (same src, srcset and sizes) only on the home page, and
// the layout and page share one product read.
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";

const h = vi.hoisted(() => ({ path: null as string | null, preload: vi.fn() }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(h.path ? { "x-kgosi-path": h.path } : {}),
}));
vi.mock("react-dom", async (orig) => ({ ...(await orig<typeof import("react-dom")>()), preload: h.preload }));
const db = vi.hoisted(() => ({ store: null as null | Record<string, unknown>, product: null as null | Record<string, unknown> }));
vi.mock("@/lib/shop/store", async (orig) => ({
  storefrontShows: (await orig<typeof import("@/lib/shop/store")>()).storefrontShows,
  loadStore: async (slug: string) => (db.store && db.store.slug === slug ? db.store : null),
  activeProducts: async () => [],
  decodeParam: (raw: string) => decodeURIComponent(raw),
  activeProduct: async (_id: string, slug: string) => (db.product && slug === "tee" ? db.product : null),
}));
vi.mock("next/navigation", async (orig) => ({
  ...(await orig<typeof import("next/navigation")>()),
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
}));

import { Hero } from "@/app/(home)/Hero";
import { HERO_SIZES, SHOP_HERO_IMAGE, heroPreload, unsplashSrcSet } from "@/lib/responsive-image";
import { isStoreHome } from "@/lib/shop/view";
import StoreLayout from "@/app/[store]/layout";
import ProductGuard from "@/app/[store]/p/[product]/layout";

afterEach(() => {
  cleanup();
  h.preload.mockReset();
  h.path = null;
  db.store = null;
  db.product = null;
});

describe("hero picture", () => {
  it("is eager, high priority and full width", () => {
    const { container } = render(<Hero aside={null} />);
    const img = container.querySelector("img")!;
    expect(img.getAttribute("loading")).toBe("eager");
    expect(img.getAttribute("fetchpriority")).toBe("high");
    expect(img.getAttribute("sizes")).toBe(HERO_SIZES);
    expect(img.getAttribute("src")).toBe(SHOP_HERO_IMAGE);
    expect(img.getAttribute("srcset")).toBe(unsplashSrcSet(SHOP_HERO_IMAGE));
  });
});

describe("heroPreload", () => {
  it("matches the hero img for an Unsplash photo", () => {
    expect(heroPreload(SHOP_HERO_IMAGE)).toEqual({
      href: SHOP_HERO_IMAGE,
      options: { as: "image", fetchPriority: "high", imageSizes: "100vw", imageSrcSet: unsplashSrcSet(SHOP_HERO_IMAGE) },
    });
  });
  it("leaves out srcset for an owner upload", () => {
    const p = heroPreload("/uploads/hero.jpg");
    expect(p.options).not.toHaveProperty("imageSrcSet");
    expect(p.href).toBe("/uploads/hero.jpg");
  });
});

describe("isStoreHome", () => {
  it("is true only for the store's own home path", () => {
    expect(isStoreHome("s", "/s")).toBe(true);
    expect(isStoreHome("s", "/s/")).toBe(true);
    expect(isStoreHome("s", "/s/shop")).toBe(false);
    expect(isStoreHome("s", "/")).toBe(false);
    expect(isStoreHome("s", null)).toBe(false);
  });
});

const STORE = {
  id: "st-lcp-1",
  slug: "lcp-shop-x1",
  name: "LCP Shop",
  status: "open",
  heroImageUrl: null,
  logoUrl: null,
  subscription: null,
  deliveryCents: 0,
  about: "",
  tagline: "",
  kind: "Streetwear",
};

describe("store layout preload", () => {
  it("preloads the hero on the home page only", async () => {
    db.store = { ...STORE };
    h.path = "/lcp-shop-x1";
    await StoreLayout({ children: null, params: Promise.resolve({ store: "lcp-shop-x1" }) });
    expect(h.preload).toHaveBeenCalledWith(SHOP_HERO_IMAGE, heroPreload(SHOP_HERO_IMAGE).options);

    h.preload.mockReset();
    h.path = "/lcp-shop-x1/shop";
    await StoreLayout({ children: null, params: Promise.resolve({ store: "lcp-shop-x1" }) });
    expect(h.preload).not.toHaveBeenCalled();
  });
  it("preloads the store's own photo, and nothing for a store on hold", async () => {
    db.store = { ...STORE, heroImageUrl: "https://images.unsplash.com/photo-1?w=1400&q=80" };
    h.path = "/lcp-shop-x1";
    await StoreLayout({ children: null, params: Promise.resolve({ store: "lcp-shop-x1" }) });
    expect(h.preload.mock.calls[0][0]).toBe("https://images.unsplash.com/photo-1?w=1400&q=80");

    h.preload.mockReset();
    db.store = { ...STORE, status: "on_hold" };
    await StoreLayout({ children: null, params: Promise.resolve({ store: "lcp-shop-x1" }) });
    expect(h.preload).not.toHaveBeenCalled();
  });
});

describe("product page main photo (fix/pdp-cold-lcp)", () => {
  const pp = (store: string, product: string) => ({ params: Promise.resolve({ store, product }) });
  const PHOTO = "https://images.unsplash.com/photo-1?w=700&q=80";

  it("preloads the main photo at high priority before the page streams", async () => {
    db.store = { slug: "s", id: "st", status: "open" };
    db.product = { imageUrl: PHOTO, hoverImageUrl: "https://images.unsplash.com/photo-2?w=700&q=80", galleryUrls: [] };
    expect(await ProductGuard({ children: "page", ...pp("s", "tee") })).toBe("page");
    expect(h.preload).toHaveBeenCalledTimes(1);
    expect(h.preload).toHaveBeenCalledWith(PHOTO, { as: "image", fetchPriority: "high" });
  });

  it("preloads nothing for a missing product or a store on hold", async () => {
    db.store = { slug: "s", id: "st", status: "open" };
    await expect(ProductGuard({ children: "page", ...pp("s", "nope") })).rejects.toThrow("NOT_FOUND");
    db.store = { slug: "s", id: "st", status: "hold" };
    expect(await ProductGuard({ children: "page", ...pp("s", "nope") })).toBe("page");
    expect(h.preload).not.toHaveBeenCalled();
  });
});
