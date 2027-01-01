// Step 16, the Categories template and the Home decor demo: the "Kgosi demo:
// Home decor" store from its migration, and the HD-home, HD-categories,
// HD-shop and HD-set screens, with their words, links and states, on the same
// template as Grocery. Grocery's pages and the older demo stores stay as they
// were. The demo rows are read, never changed; the test's own stores carry a
// random suffix and are removed in afterAll.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { randomBytes } from "node:crypto";

const req = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => req.headers }));
const nav = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => nav.path,
}));

import { prisma } from "@/lib/db";
import StoreLayout from "@/app/[store]/layout";
import StoreHomePage from "@/app/[store]/(home)/page";
import StoreCategoriesPage, { metadata as categoriesMetadata } from "@/app/[store]/categories/page";
import StoreCategoryPage, { generateMetadata as categoryMetadata } from "@/app/[store]/categories/[category]/page";
import StoreSetsPage from "@/app/[store]/sets/page";
import StoreSetPage, { generateMetadata as setMetadata } from "@/app/[store]/sets/[set]/page";
import StoreAislesPage from "@/app/[store]/aisles/page";
import StoreNotFound from "@/app/[store]/not-found";
import {
  CATEGORY_SHELF_KINDS,
  aisleHref,
  aislesHref,
  groceryItem,
  isCategoryShelfKind,
  isGroceryKind,
  isShelfKind,
  popularChips,
  shelfBase,
  shelfFilters,
  shelfSorts,
  sortAndFilter,
  subChips,
  type GroceryAisle,
  type GroceryProduct,
} from "@/lib/shop/grocery";
import { SHELF_LOOKS, shelfLook } from "@/lib/shop/shelf-looks";
import { addAllLabel, pieceCount, setHref, setPieces, setTotal, setsHref } from "@/lib/shop/shelf-sets";
import { storeSets } from "@/lib/shop/shelf-sets-data";
import { freeOverLine } from "@/components/storefront/ShelfHome";
import { ALL_AISLES_LEAD, ALL_CATEGORIES_LEAD } from "@/components/storefront/GroceryAisles";
import { PER_KILO_NOTE } from "@/components/storefront/AisleListing";
import { storeFooterColumns, storeNav } from "@/components/storefront/StoreShell";
import { GROCERY_LIST_WORDS } from "@/components/storefront/StoreNewsletter";
import { isAccountKind } from "@/lib/shop/account-kinds";
import { faqRows, shippingRows, type HelpFacts } from "@/lib/shop/store-help-words";
import { helpFacts } from "@/lib/shop/store-help";
import { isGroupIcon } from "@/lib/dashboard/aisle-words";
import { ICON_NAMES } from "@/app/fonts";
import { PLACEHOLDER_IMAGE } from "@/lib/shop/view";

const DEMO = "kgosi-demo-home-decor";
const GROCERY = "kgosi-demo-grocery";
const SUFFIX = randomBytes(4).toString("hex");
const storeIds: string[] = [];

async function show(node: ReactNode) {
  let out!: ReturnType<typeof render>;
  await act(async () => {
    out = render(<>{node}</>);
  });
  return out;
}
const p = (store: string) => ({ params: Promise.resolve({ store }) });
const pc = (store: string, category: string, sub?: string) => ({
  params: Promise.resolve({ store, category }),
  searchParams: Promise.resolve(sub === undefined ? {} : { sub }),
});
const ps = (store: string, set: string) => ({ params: Promise.resolve({ store, set }) });
async function inStore(slug: string, page: Promise<ReactNode> | ReactNode) {
  const child = await page;
  return show(await StoreLayout({ children: child, ...p(slug) }));
}
async function errorOf(run: Promise<unknown>): Promise<string> {
  try {
    await run;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}
const cardLines = (root: HTMLElement) =>
  within(root)
    .getAllByRole("link")
    .filter((a) => a.getAttribute("href")?.includes("/p/"))
    .map((a) => a.textContent);

let real: { id: string; slug: string };
let bare: { id: string; slug: string };
let held: { id: string; slug: string };
let otherCategory: string;

beforeAll(async () => {
  document.cookie = "kgosi-count-visits=0; Path=/";
  const mk = async (tag: string, data: Record<string, unknown>) => {
    const s = await prisma.store.create({
      data: {
        slug: `hd-${tag}-${SUFFIX}`,
        name: `Decor ${tag} ${SUFFIX}`,
        subscription: { create: { plan: "starter", status: "active", amountCents: 57500 } },
        ...data,
      },
    });
    storeIds.push(s.id);
    return s;
  };
  // A real Home decor store: no free delivery, no note, no set, no categories.
  bare = await mk("bare", { kind: "Home decor" });
  real = await mk("real", { kind: " Home decor ", about: "Made here." });
  held = await mk("held", { kind: "Home decor", status: "on_hold" });
  const c = await prisma.storeCategory.create({ data: { storeId: real.id, name: "Lamps", icon: "lightbulb" } });
  otherCategory = c.id;
  await prisma.storeProduct.create({ data: { storeId: real.id, slug: "lamp", name: "Lamp", priceCents: 50000, stock: 2, categoryId: c.id } });
});

afterEach(() => {
  cleanup();
  nav.path = "/";
});

afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
});

describe("the Categories template", () => {
  it("runs the built Categories kinds on the Grocery template, and only those", () => {
    expect(CATEGORY_SHELF_KINDS).toEqual(["Home decor", "Handmade gifts", "Kids' toys", "Pet supplies", "Phone accessories"]);
    expect(Object.keys(SHELF_LOOKS)).toEqual([...CATEGORY_SHELF_KINDS]);
    expect(isCategoryShelfKind("Home decor")).toBe(true);
    expect(isCategoryShelfKind(" Home decor ")).toBe(true);
    expect(isShelfKind("Home decor")).toBe(true);
    expect(isShelfKind("Grocery")).toBe(true);
    expect(isGroceryKind("Home decor")).toBe(false);
    // The older demo stores' kinds keep their own pages.
    for (const k of ["Clothing", "Streetwear", "Beauty", "Bakery", "Food", "Other", "", null, undefined]) {
      expect(isShelfKind(k)).toBe(false);
      expect(shelfLook(k)).toBeNull();
    }
    expect(shelfBase("Grocery")).toBe("aisles");
    expect(shelfBase("Home decor")).toBe("categories");
    expect(shelfLook("Home decor")?.heroKicker).toBe("Home decor");
    expect(isAccountKind("Home decor")).toBe(true);
  });

  it("builds /categories links on a Categories store and keeps /aisles on Grocery", () => {
    expect(aislesHref("s")).toBe("/s/aisles");
    expect(aislesHref("s", "categories")).toBe("/s/categories");
    expect(aisleHref("s", "a b")).toBe("/s/aisles/a%20b");
    expect(aisleHref("s", "a", "x y", "categories")).toBe("/s/categories/a?sub=x%20y");
    expect(setsHref("s")).toBe("/s/sets");
    expect(setHref("s", "a b")).toBe("/s/sets/a%20b");
  });

  it("puts the store's own card line and light label on a card, and keeps Grocery's line otherwise", () => {
    const aisles: GroceryAisle[] = [{ id: "c", name: "Living room", icon: "chair", showInBar: true, subs: [{ id: "s", name: "Vases" }] }];
    const base: GroceryProduct = {
      id: "1", slug: "v", name: "Vase", priceCents: 42000, compareAtCents: null, imageUrl: null, hoverImageUrl: null, galleryUrls: [], tag: "", category: "Living room",
      stock: 9, createdAt: new Date("2026-12-30T12:00:00Z"), sizes: [], categoryId: "c", subCategoryId: "s", featured: true, soldBy: "each", unitAmount: null, unitApprox: false,
    };
    const plain = groceryItem(base, aisles);
    expect(plain.kicker).toBe("Vases · each");
    expect(plain.badge).toBeUndefined();
    const own = groceryItem({ ...base, cardLine: " Living room · H 32 cm · Stoneware ", badge: " Big item " }, aisles);
    expect(own.kicker).toBe("Living room · H 32 cm · Stoneware");
    expect(own.badge).toBe("Big item");
    expect(groceryItem({ ...base, cardLine: "  ", badge: "" }, aisles).kicker).toBe("Vases · each");
    // No photo: the store's plain no-photo card.
    expect(own.image).toBe(PLACEHOLDER_IMAGE);
  });

  it("sorts newest first and names the toolbar's first choices with the store's words", () => {
    const items = [
      { id: "a", price: 300, soldOut: false, createdAt: "2026-12-01T00:00:00.000Z" },
      { id: "b", price: 100, soldOut: false, createdAt: "2026-12-03T00:00:00.000Z" },
      { id: "c", price: 200, soldOut: true, createdAt: "2026-12-02T00:00:00.000Z", compareAt: 250 },
      { id: "d", price: 50, soldOut: false },
    ];
    expect(sortAndFilter(items, "newest", "all").map((i) => i.id)).toEqual(["b", "c", "a", "d"]);
    expect(sortAndFilter(items, "newest", "stock").map((i) => i.id)).toEqual(["b", "a", "d"]);
    expect(shelfSorts({ value: "newest", label: "Newest" })).toEqual([
      { value: "newest", label: "Newest" },
      { value: "low", label: "Price, low to high" },
      { value: "high", label: "Price, high to low" },
    ]);
    expect(shelfSorts({ value: "popular", label: "Most popular" })[0]).toEqual({ value: "popular", label: "Most popular" });
    expect(shelfFilters("Colour, material, size").map((f) => f.label)).toEqual(["Colour, material, size", "On sale", "In stock", "On sale, in stock"]);
  });

  it("counts a set's pieces and total", () => {
    const item = (price: number) => ({ item: { price } as never, detail: "" });
    const set = { items: [item(395000), item(69000), item(52000), item(29500)] };
    expect(setTotal(set)).toBe(545500);
    expect(setPieces(set)).toBe("4 pieces · R5,455");
    expect(pieceCount(1)).toBe("1 piece");
    expect(addAllLabel(4)).toBe("Add all 4 to bag");
    expect(addAllLabel(1)).toBe("Add it to bag");
    expect(freeOverLine(150000)).toBe("Free over R1,500");
  });

  it("gives the store's category icons a place in the icon font and the owner's choices", () => {
    for (const i of ["chair", "bed", "restaurant", "bathtub", "lightbulb", "potted_plant", "texture", "image"]) {
      expect(isGroupIcon(i)).toBe(true);
      expect(ICON_NAMES).toContain(i);
    }
    expect([...ICON_NAMES]).toEqual([...ICON_NAMES].sort());
  });

  it("leaves the fresh food rows off a Categories store's help pages, and keeps them on Grocery", () => {
    const f: HelpFacts = {
      name: "S", deliveryCents: 9500, freeDeliveryFromCents: 150000, slotCutoffMinute: null, slotClosedDays: "", slotArea: "", deliveryArea: "Gauteng", returnsWindowHours: 24, paymentProvider: "payfast",
    };
    expect(shippingRows(f).map((r) => r.title)).toContain("Returns");
    expect(faqRows(f).map((r) => r.title)).toContain("What if something isn't fresh?");
    const decor = { ...f, food: false };
    expect(shippingRows(decor).map((r) => r.title)).toEqual(["Delivery", "Delivery area", "Refunds"]);
    expect(faqRows(decor).map((r) => r.title)).not.toContain("What if something isn't fresh?");
  });

  it("draws the Categories menu and footer, and keeps Grocery's and the older stores'", () => {
    const shelf = { first: { label: "Living room", href: "/s/categories/c" }, special: { menu: "Sets", footer: "Sets", href: "/s/sets" } };
    expect(storeNav("s", ["A", "B"], false, undefined, shelf)).toEqual([
      { label: "Categories", href: "/s/categories" },
      { label: "Living room", href: "/s/categories/c" },
      { label: "Sets", href: "/s/sets" },
    ]);
    expect(storeNav("s", [], false, undefined, { first: null, special: null })).toEqual([{ label: "Categories", href: "/s/categories" }]);
    expect(storeNav("s", [], true).map((l) => l.label)).toEqual(["Aisles", "Recipes", "Buy again"]);
    expect(storeNav("s", ["A", "B"]).map((l) => l.label)).toEqual(["Shop", "A", "B"]);
    const contact = { email: "a@b.co", whatsapp: null, instagram: null, facebook: null };
    const cols = storeFooterColumns("s", contact, { hasAbout: true, shelf });
    expect(cols.map((c) => [c.heading, c.items.map((i) => i.label)])).toEqual([
      ["Shop", ["All categories", "Sets", "Your bag", "Wishlist"]],
      ["Help", ["Delivery & returns", "Contact", "FAQ"]],
      ["Brand", ["About", "Account"]],
    ]);
    expect(storeFooterColumns("s", contact, { shelf: { first: null, special: null } })[0].items.map((i) => i.label)).toEqual(["All categories", "Your bag", "Wishlist"]);
    // On hold: the shelf store's columns link to none of its pages.
    expect(storeFooterColumns("s", contact, { open: false, shelf }).map((c) => c.heading)).toEqual(["Help"]);
    expect(storeFooterColumns("s", contact, { grocery: true })[0].items.map((i) => i.label)).toEqual(["All aisles", "Recipes", "Buy again", "Wishlist"]);
    expect(storeFooterColumns("s", contact)[0].items.map((i) => i.label)).toEqual(["Shop all", "Wishlist", "Cart"]);
  });
});

describe("the Home decor demo", () => {
  it("is seeded as drawn: kind, words, colours, delivery and complimentary plan", async () => {
    const s = await prisma.store.findUniqueOrThrow({ where: { slug: DEMO }, include: { subscription: true } });
    expect(s).toMatchObject({
      name: "Kgosi demo: Home decor",
      kind: "Home decor",
      tagline: "Pieces for a calm home.",
      isDemo: true,
      status: "open",
      colorPrimary: "#6B4A32",
      colorAccent: "#B8954F",
      colorBackground: "#F4EFE7",
      deliveryCents: 9500,
      freeDeliveryFromCents: 150000,
      deliveryNote: "Gauteng in 2 to 4 working days. Big items come with a two-person team for R350.",
      usePlatformSandbox: true,
    });
    expect(s.subscription).toMatchObject({ complimentary: true, status: "active" });
    // Never another brand, nothing about the codebase's own name.
    expect(`${s.name} ${s.tagline} ${s.about}`).not.toMatch(/miyaki/i);
    const cats = await prisma.storeCategory.findMany({ where: { storeId: s.id }, orderBy: { sortOrder: "asc" }, include: { subs: { orderBy: { sortOrder: "asc" } } } });
    expect(cats.map((c) => [c.name, c.icon])).toEqual([
      ["Living room", "chair"],
      ["Bedroom", "bed"],
      ["Kitchen & dining", "restaurant"],
      ["Bathroom", "bathtub"],
      ["Lighting", "lightbulb"],
      ["Plants & vases", "potted_plant"],
      ["Textiles", "texture"],
      ["Wall art", "image"],
    ]);
    expect(cats[0].subs.map((x) => x.name)).toEqual(["Vases", "Seating", "Shelf decor"]);
    const products = await prisma.storeProduct.findMany({ where: { storeId: s.id }, orderBy: { createdAt: "desc" } });
    expect(products.map((x) => [x.name, x.priceCents, x.compareAtCents, x.tag, x.badge])).toEqual([
      ["Textured stoneware vase", 42000, null, "New", ""],
      ["Ring vase", 38000, null, "", ""],
      ["Rattan peacock chair", 395000, null, "", "Big item"],
      ["Dried palm leaves in vase", 52000, 59000, "", ""],
      ["Ceramic shapes, set of 5", 65000, null, "", ""],
      ["Carved wooden elephant", 29500, null, "", ""],
      ["Linen cushion covers, set of 3", 69000, null, "", ""],
      // HD-categories' "Plants & vases: 3 items" (step 16, part 3).
      ["Potted olive tree", 45000, null, "", ""],
      ["Snake plant in clay pot", 38000, null, "", ""],
      ["Tall glass vase", 26000, null, "", ""],
    ]);
    // Drawn photos are served from the site (migration 20270101000100_demo_store_photos).
    expect(products.every((x) => (x.imageUrl === null || x.imageUrl.startsWith("/demo/home-decor/")) && x.hoverImageUrl === null && x.galleryUrls.length === 0)).toBe(true);
    expect(s.heroImageUrl).toBe("/demo/home-decor/hero.webp");
    const sets = await prisma.storeSet.findMany({ where: { storeId: s.id }, include: { items: { orderBy: { sortOrder: "asc" }, include: { product: true } } } });
    expect(sets.map((x) => [x.name, x.items.map((i) => i.product.name)])).toEqual([
      ["The reading corner", ["Rattan peacock chair", "Linen cushion covers, set of 3", "Dried palm leaves in vase", "Carved wooden elephant"]],
    ]);
  });
});

describe("HD-home", () => {
  it("draws the hero, Delivery card, about band, Shop by category, the collection, Goes together and the list band", async () => {
    const { container } = await inStore(DEMO, StoreHomePage(p(DEMO)));
    const main = container.querySelector("main")!;
    expect(within(main).getByText("Home decor")).toBeInTheDocument();
    expect(within(main).getByRole("heading", { level: 1, name: "Pieces for a calm home." })).toBeInTheDocument();
    expect(within(main).getByText("This is a demo store to show what a home decor shop looks like on Kgosi.")).toBeInTheDocument();
    expect(within(main).getByRole("link", { name: /Shop the collection/ }).getAttribute("href")).toBe(`/${DEMO}/categories/demo_home_decor_living-room`);
    expect(within(main).getAllByRole("link", { name: "All categories" }).map((a) => a.getAttribute("href"))).toEqual([`/${DEMO}/categories`, `/${DEMO}/categories`]);
    expect(within(main).getByText("Delivery")).toBeInTheDocument();
    expect(within(main).getByText("Free over R1,500")).toBeInTheDocument();
    expect(within(main).getByText("Gauteng in 2 to 4 working days. Big items come with a two-person team for R350.")).toBeInTheDocument();
    expect(within(main).getByRole("link", { name: "See the reading corner set" }).getAttribute("href")).toBe(`/${DEMO}/sets/reading-corner`);
    expect(within(main).getByText(/^Homeware from small South African makers\./)).toBeInTheDocument();
    expect(within(main).getByRole("heading", { level: 2, name: "Shop by category" })).toBeInTheDocument();
    const tiles = within(main).getByRole("heading", { level: 2, name: "Shop by category" }).closest("section")!;
    expect(within(tiles).getAllByRole("link").slice(1).map((a) => a.textContent)).toEqual([
      "chairLiving room6 items in the demo",
      "bedBedroomEmpty in the demo",
      "restaurantKitchen & diningEmpty in the demo",
      "bathtubBathroomEmpty in the demo",
      "lightbulbLightingEmpty in the demo",
      "potted_plantPlants & vases3 items in the demo",
      "textureTextilesEmpty in the demo",
      "imageWall artEmpty in the demo",
    ]);
    const collection = within(main).getByRole("heading", { level: 2, name: "The collection" }).closest("section")!;
    expect(within(collection).getByText("Index · 6 items")).toBeInTheDocument();
    expect(within(collection).getAllByRole("link").filter((a) => !a.getAttribute("href")?.includes("/p/")).map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["All (6)", `/${DEMO}/categories`],
      ["Vases (2)", `/${DEMO}/categories/demo_home_decor_living-room?sub=demo_home_decor_sub_vases`],
      ["Seating (1)", `/${DEMO}/categories/demo_home_decor_living-room?sub=demo_home_decor_sub_seating`],
      ["Shelf decor (3)", `/${DEMO}/categories/demo_home_decor_living-room?sub=demo_home_decor_sub_shelf-decor`],
    ]);
    const lines = cardLines(collection);
    expect(lines).toHaveLength(6);
    expect(lines[0]).toContain("New");
    expect(lines[0]).toContain("Textured stoneware vase");
    expect(lines[0]).toContain("Living room · H 32 cm · Stoneware");
    expect(lines[2]).toContain("Big item");
    expect(lines[2]).toContain("Living room · H 150 cm · Big item");
    expect(lines[3]).toContain("Sale");
    expect(lines[3]).toContain("R590");
    expect(lines[4]).toContain("Only 3 left");
    expect(lines[5]).toContain("Shelf · H 18 cm · Pine");
    const band = within(main).getByRole("heading", { level: 2, name: "The reading corner" }).closest("section")!;
    expect(within(band).getByText("Goes together")).toBeInTheDocument();
    expect(within(band).getByText(/^Four pieces chosen to sit together/)).toBeInTheDocument();
    expect(within(band).getByText("4 pieces · R5,455")).toBeInTheDocument();
    // The band's photo is the set's drawn cover, lazy below the fold.
    const bandImg = band.querySelector("img")!;
    expect([bandImg.getAttribute("src"), bandImg.getAttribute("loading"), bandImg.getAttribute("width"), bandImg.getAttribute("height")]).toEqual(["/demo/home-decor/rattan-peacock-chair.webp", "lazy", "600", "800"]);
    expect(within(band).getByRole("link", { name: /See the set/ }).getAttribute("href")).toBe(`/${DEMO}/sets/reading-corner`);
    expect(within(main).getByText("The list")).toBeInTheDocument();
    expect(within(main).getByRole("heading", { level: 2, name: "New pieces first" })).toBeInTheDocument();
    expect(within(main).getByText("A message when new pieces arrive, and nothing else.")).toBeInTheDocument();
    expect(within(main).queryByText(GROCERY_LIST_WORDS.title)).toBeNull();
  });

  it("puts the category bar, the Categories menu, the account icon and the Grocery footer around it", async () => {
    const { container } = await inStore(DEMO, StoreHomePage(p(DEMO)));
    const bar = container.querySelector('nav[aria-label="Categories"]')!;
    expect(within(bar as HTMLElement).getAllByRole("link").map((a) => a.textContent)).toEqual([
      "menuAll categories", "Living room", "Bedroom", "Kitchen & dining", "Bathroom", "Lighting", "Plants & vases", "Textiles", "Wall art",
    ]);
    const header = container.querySelector("header")!;
    expect(within(header).getByRole("link", { name: "Categories" }).getAttribute("href")).toBe(`/${DEMO}/categories`);
    expect(within(header).getByRole("link", { name: "Living room" }).getAttribute("href")).toBe(`/${DEMO}/categories/demo_home_decor_living-room`);
    expect(within(header).getByRole("link", { name: "Sets" }).getAttribute("href")).toBe(`/${DEMO}/sets`);
    expect(within(header).getByRole("link", { name: /Account/i }).getAttribute("href")).toBe(`/${DEMO}/account`);
    expect(within(header).getByRole("link", { name: /Search/i }).getAttribute("href")).toBe(`/${DEMO}/categories/demo_home_decor_living-room`);
    const footer = container.querySelector("footer")!;
    for (const name of ["All categories", "Sets", "Your bag", "Wishlist", "Delivery & returns", "Contact", "FAQ", "About", "Account", "POPIA", "Terms", "Privacy", "Store runs on Kgosi"]) {
      expect(within(footer).getAllByRole("link", { name }).length).toBeGreaterThan(0);
    }
    expect(container.querySelector("[data-store-cookies]")).not.toBeNull();
    expect(container.textContent).not.toMatch(/miyaki/i);
  });

  it("leaves the Delivery card and the set band out of a real store without them", async () => {
    const { container } = await inStore(bare.slug, StoreHomePage(p(bare.slug)));
    const main = container.querySelector("main")!;
    expect(within(main).queryByText("Delivery")).toBeNull();
    expect(within(main).queryByText("Goes together")).toBeNull();
    expect(within(main).queryByRole("heading", { name: "Shop by category" })).toBeNull();
    expect(within(main).getByRole("link", { name: /Shop the collection/ }).getAttribute("href")).toBe(`/${bare.slug}/categories`);
    const header = container.querySelector("header")!;
    expect(within(header).getAllByRole("link").map((a) => a.textContent)).toContain("Categories");
    expect(within(header).queryByRole("link", { name: "Sets" })).not.toBeNull();
  });

  it("counts a real store's tiles by product, not by demo words", async () => {
    const { container } = await inStore(real.slug, StoreHomePage(p(real.slug)));
    expect(within(container.querySelector("main")!).getByText("1 product")).toBeInTheDocument();
  });

  it("shows only the break page on a store on hold", async () => {
    expect(await StoreHomePage(p(held.slug))).toBeNull();
    const { container } = await show(await StoreLayout({ children: null, ...p(held.slug) }));
    expect(container.querySelector('nav[aria-label="Categories"]')).toBeNull();
  });
});

describe("HD-categories", () => {
  it("draws All categories with its line and a tile per category", async () => {
    expect(categoriesMetadata).toEqual({ title: "All categories" });
    const { container } = await inStore(DEMO, StoreCategoriesPage(p(DEMO)));
    const main = container.querySelector("main")!;
    expect(within(main).getByText("Shop")).toBeInTheDocument();
    expect(within(main).getByRole("heading", { level: 1, name: "All categories" })).toBeInTheDocument();
    expect(within(main).getByText(ALL_CATEGORIES_LEAD)).toBeInTheDocument();
    expect(ALL_CATEGORIES_LEAD).toBe("Pick a category to see everything in it. In a real store each category shows how many products it has.");
    const links = within(main).getAllByRole("link");
    expect(links).toHaveLength(8);
    expect(links[0].getAttribute("href")).toBe(`/${DEMO}/categories/demo_home_decor_living-room`);
  });

  it("is not found on Grocery or an older store, and Grocery keeps its own aisles page", async () => {
    expect(await errorOf(StoreCategoriesPage(p(GROCERY)))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await errorOf(StoreCategoriesPage(p("kgosi-demo-streetwear")))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await errorOf(StoreCategoriesPage(p("no-such-store-here")))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await errorOf(StoreAislesPage(p(DEMO)))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await StoreCategoriesPage(p(held.slug))).toBeNull();
    const { container } = await inStore(GROCERY, StoreAislesPage(p(GROCERY)));
    expect(within(container.querySelector("main")!).getByText(ALL_AISLES_LEAD)).toBeInTheDocument();
  });
});

describe("HD-shop", () => {
  it("draws the breadcrumb, Category · 6 items, the chips, the store's Sort, Filter and note, and the grid", async () => {
    expect(await categoryMetadata(pc(DEMO, "demo_home_decor_living-room"))).toEqual({ title: "Living room" });
    const { container } = await inStore(DEMO, StoreCategoryPage(pc(DEMO, "demo_home_decor_living-room")));
    const main = container.querySelector("main")!;
    expect(within(main).getByRole("link", { name: "Categories" }).getAttribute("href")).toBe(`/${DEMO}/categories`);
    expect(within(main).getByText("Category · 6 items")).toBeInTheDocument();
    expect(within(main).getByRole("heading", { level: 1, name: "Living room" })).toBeInTheDocument();
    expect(within(main).getByRole("link", { name: "All (6)" }).getAttribute("aria-current")).toBe("page");
    expect(within(main).getByRole("link", { name: "Shelf decor (3)" }).getAttribute("href")).toBe(`/${DEMO}/categories/demo_home_decor_living-room?sub=demo_home_decor_sub_shelf-decor`);
    // The boxes show the first choices' words (a real select sits over each).
    expect(within(main).getByLabelText("Sort").closest("label")!.textContent).toMatch(/^SortNewestexpand_more/);
    expect(within(main).getByLabelText("Filter").closest("label")!.textContent).toMatch(/^FilterColour, material, sizeexpand_more/);
    expect(within(main).getByText("Every card shows the size")).toBeInTheDocument();
    expect(within(main).queryByText(PER_KILO_NOTE)).toBeNull();
    expect(cardLines(main).map((l) => l?.match(/(Textured stoneware vase|Ring vase|Rattan peacock chair|Dried palm leaves in vase|Ceramic shapes, set of 5|Carved wooden elephant)/)?.[0])).toEqual([
      "Textured stoneware vase", "Ring vase", "Rattan peacock chair", "Dried palm leaves in vase", "Ceramic shapes, set of 5", "Carved wooden elephant",
    ]);
    // Price, low to high.
    await act(async () => {
      fireEvent.change(within(main).getByLabelText("Sort"), { target: { value: "low" } });
    });
    expect(cardLines(main)[0]).toContain("Carved wooden elephant");
    await act(async () => {
      fireEvent.change(within(main).getByLabelText("Filter"), { target: { value: "sale" } });
    });
    expect(cardLines(main)).toHaveLength(1);
  });

  it("shows one sub-category's products, and ignores a sub that isn't this category's", async () => {
    const one = await inStore(DEMO, StoreCategoryPage(pc(DEMO, "demo_home_decor_living-room", "demo_home_decor_sub_vases")));
    expect(cardLines(one.container.querySelector("main")!)).toHaveLength(2);
    cleanup();
    const odd = await inStore(DEMO, StoreCategoryPage(pc(DEMO, "demo_home_decor_living-room", "nope")));
    expect(cardLines(odd.container.querySelector("main")!)).toHaveLength(6);
  });

  it("says Empty in the demo for an empty category", async () => {
    const { container } = await inStore(DEMO, StoreCategoryPage(pc(DEMO, "demo_home_decor_bedroom")));
    expect(within(container.querySelector("main")!).getByText("Empty in the demo")).toBeInTheDocument();
  });

  it("is not found for another store's category, a bad id, Grocery or an older store", async () => {
    expect(await errorOf(StoreCategoryPage(pc(DEMO, otherCategory)))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await errorOf(StoreCategoryPage(pc(DEMO, "%E0%A4%A")))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await errorOf(StoreCategoryPage(pc(GROCERY, "demo_grocery_fruit-veg")))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await categoryMetadata(pc(GROCERY, "demo_grocery_fruit-veg"))).toEqual({});
    expect(await StoreCategoryPage(pc(held.slug, "x")).catch((e) => String(e.digest))).toContain("404");
  });

  it("keeps the Grocery aisle chips and links on /aisles", () => {
    const aisle: GroceryAisle = { id: "a", name: "Fruit", icon: "nutrition", showInBar: true, subs: [{ id: "s", name: "Berries" }] };
    const items = [{ aisleId: "a", subId: "s", group: "Berries" }] as never[];
    expect(subChips("g", aisle, items, null).map((c) => c.href)).toEqual(["/g/aisles/a", "/g/aisles/a?sub=s"]);
    expect(subChips("g", aisle, items, "s", "categories").map((c) => c.href)).toEqual(["/g/categories/a", "/g/categories/a?sub=s"]);
    expect(popularChips("g", items).map((c) => c.href)).toEqual(["/g/aisles", "/g/aisles/a?sub=s"]);
  });
});

describe("HD-set", () => {
  it("draws the breadcrumb, each piece with its line and price, the total, the button, the delivery box and More pieces", async () => {
    expect(await setMetadata(ps(DEMO, "reading-corner"))).toEqual({ title: "The reading corner" });
    const { container } = await inStore(DEMO, StoreSetPage(ps(DEMO, "reading-corner")));
    const main = container.querySelector("main")!;
    expect(main.textContent).toContain("Shop / Sets / The reading corner");
    expect(within(main).getByRole("link", { name: "Shop" }).getAttribute("href")).toBe(`/${DEMO}/categories/demo_home_decor_living-room`);
    expect(within(main).getByText("Goes together · 4 pieces")).toBeInTheDocument();
    // HD-set's cover: the set's drawn photo, first on the page, so not lazy.
    const cover = main.querySelector("img")!;
    expect([cover.getAttribute("src"), cover.getAttribute("loading"), cover.getAttribute("width"), cover.getAttribute("height")]).toEqual(["/demo/home-decor/rattan-peacock-chair.webp", null, "600", "800"]);
    expect(within(main).getByRole("heading", { level: 1, name: "The reading corner" })).toBeInTheDocument();
    expect(within(main).getByText(/^A chair to sink into/)).toBeInTheDocument();
    for (const [name, line, price] of [
      ["Rattan peacock chair", "H 150 × W 95 × D 70 cm · Big item, R350 delivery", "R3,950"],
      ["Linen cushion covers, set of 3", "50 × 50 cm each · Washed linen", "R690"],
      ["Dried palm leaves in vase", "H 55 cm · Ceramic vase, dried palm", "R520"],
      ["Carved wooden elephant", "H 18 × W 16 cm · Pine", "R295"],
    ]) {
      const row = within(main).getByRole("link", { name }).closest("div")!.parentElement!;
      expect(row.textContent).toContain(line);
      expect(row.textContent).toContain(price);
      expect(within(row).getByRole("button", { name: `Add ${name}` })).toBeInTheDocument();
    }
    expect(within(main).getByText("All 4 pieces")).toBeInTheDocument();
    expect(within(main).getByText("R5,455")).toBeInTheDocument();
    expect(within(main).getByRole("button", { name: /Add all 4 to bag/ })).toBeInTheDocument();
    expect(within(main).getByText("Delivery for the set: R350")).toBeInTheDocument();
    expect(within(main).getByText(/^The chair is a big item/)).toBeInTheDocument();
    const more = within(main).getByRole("heading", { level: 2, name: "Add to the corner" }).closest("section")!;
    expect(within(more).getByText("More pieces")).toBeInTheDocument();
    expect(cardLines(more).map((l) => l?.match(/(Textured stoneware vase|Ring vase|Ceramic shapes, set of 5)/)?.[0])).toEqual(["Textured stoneware vase", "Ring vase", "Ceramic shapes, set of 5"]);
  });

  it("leads Sets to the first set, and is not found without one, on another store or a bad slug", async () => {
    expect(await errorOf(StoreSetsPage(p(DEMO)))).toContain(`NEXT_REDIRECT;replace;/${DEMO}/sets/reading-corner`);
    expect(await errorOf(StoreSetsPage(p(bare.slug)))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await errorOf(StoreSetsPage(p(GROCERY)))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await StoreSetsPage(p(held.slug))).toBeNull();
    expect(await errorOf(StoreSetPage(ps(DEMO, "nope")))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await errorOf(StoreSetPage(ps(bare.slug, "reading-corner")))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await errorOf(StoreSetPage(ps(GROCERY, "reading-corner")))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await errorOf(StoreSetPage(ps(DEMO, "%E0%A4%A")))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await setMetadata(ps(DEMO, "nope"))).toEqual({});
    expect(await StoreSetPage(ps(held.slug, "x"))).toBeNull();
  });

  it("reads only a set's pieces the store still shows, and leaves out a set with none", async () => {
    const s = await prisma.storeSet.create({ data: { storeId: real.id, slug: "empty", name: "Empty" } });
    const lamp = await prisma.storeProduct.findFirstOrThrow({ where: { storeId: real.id } });
    const full = await prisma.storeSet.create({ data: { storeId: real.id, slug: "lamps", name: "Lamps", items: { create: [{ productId: lamp.id, detail: "H 40 cm" }] } } });
    expect(await storeSets(real.id, [])).toEqual([]);
    const sets = await storeSets(real.id, [{ id: lamp.id, price: 50000 } as never]);
    expect(sets.map((x) => [x.slug, x.items.map((i) => i.detail)])).toEqual([["lamps", ["H 40 cm"]]]);
    await prisma.storeSet.deleteMany({ where: { id: { in: [s.id, full.id] } } });
  });
});

describe("the store's not-found page and help facts", () => {
  it("sends a Categories store's shopper to its categories", async () => {
    req.headers = new Headers({ "x-kgosi-path": `/${DEMO}/nope` });
    try {
      const { container } = await show(await StoreNotFound());
      expect(container.textContent).toContain("Error 404");
      expect(within(container).getByRole("link", { name: /Shop all/ })).toHaveAttribute("href", `/${DEMO}/categories`);
    } finally {
      req.headers = new Headers();
    }
  });

  it("marks a Categories store's help facts as not food, and Grocery's as food", async () => {
    const decor = await prisma.store.findUniqueOrThrow({ where: { slug: DEMO }, include: { subscription: true } });
    const grocer = await prisma.store.findUniqueOrThrow({ where: { slug: GROCERY }, include: { subscription: true } });
    expect(helpFacts(decor).food).toBe(false);
    expect(helpFacts(grocer).food).toBe(true);
  });
});
