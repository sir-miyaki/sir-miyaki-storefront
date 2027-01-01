// Step 6, Grocery store browsing: the "Kgosi demo: Grocery" store from its
// migration, the price per kilo line, and the GA-home, GA-aisles, GA-aisle,
// GA-search and GR-search-none screens, with their words and states. The demo
// rows are read, never changed; the test's own stores carry a random suffix
// and are removed in afterAll.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { randomBytes } from "node:crypto";

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
const nav = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => nav.path,
}));

import { prisma } from "@/lib/db";
import { DEMOS_NOT_ON_HOME, HOME_DEMO_ORDER, homeKind, loadDemos } from "@/components/marketing/DemoStores";
import { DemoStoreGrid } from "@/components/marketing/DemoStoreGrid";
import StoreLayout from "@/app/[store]/layout";
import StoreHomePage from "@/app/[store]/(home)/page";
import StoreAislesPage, { metadata as aislesMetadata } from "@/app/[store]/aisles/page";
import StoreAislePage, { generateMetadata as aisleMetadata } from "@/app/[store]/aisles/[aisle]/page";
import { Hero } from "@/app/(home)/Hero";
import AislesLoading from "@/app/[store]/aisles/loading";
import { MAX_UNIT_AMOUNT, cardKicker, thousandths, unitLine } from "@/lib/shop/unit-line";
import {
  AISLE_FILTERS,
  AISLE_SORTS,
  DEMO_POPULAR_SEARCHES,
  NO_RESULTS,
  aisleCounts,
  aisleHref,
  aisleTileCount,
  groceryItem,
  isGroceryKind,
  itemCount,
  popularChips,
  popularItems,
  resultCount,
  searchItems,
  sortAndFilter,
  subChips,
  cardGroupLabel,
  type GroceryAisle,
  type GroceryProduct,
} from "@/lib/shop/grocery";
import { storeFooterColumns, storeNav, storeSearchHref } from "@/components/storefront/StoreShell";
import { GROCERY_SHOWN } from "@/lib/shop/grocery-shown";
import { StoreNewsletter, GROCERY_LIST_WORDS } from "@/components/storefront/StoreNewsletter";
import { ALL_AISLES_LEAD } from "@/components/storefront/GroceryAisles";
import { NOTHING_MATCHES, PER_KILO_NOTE } from "@/components/storefront/AisleListing";
import { GROCERY_KICKER } from "@/components/storefront/GroceryHome";

const DEMO = "kgosi-demo-grocery";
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
const pa = (store: string, aisle: string, sub?: string) => ({
  params: Promise.resolve({ store, aisle }),
  searchParams: Promise.resolve(sub === undefined ? {} : { sub }),
});
async function inStore(slug: string, page: Promise<ReactNode> | ReactNode) {
  const child = await page;
  return show(await StoreLayout({ children: child, ...p(slug) }));
}
async function notFoundOf(run: Promise<unknown>): Promise<string> {
  try {
    await run;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}
/** The cards' lines under their names, in grid order. */
const cardLines = (root: HTMLElement) =>
  within(root)
    .getAllByRole("link")
    .filter((a) => a.getAttribute("href")?.includes("/p/"))
    .map((a) => a.textContent);

let real: { id: string; slug: string };
let clothes: { id: string; slug: string };
let held: { id: string; slug: string };
let realAisle: string;

beforeAll(async () => {
  // The shopper already answered the cookie box (GR-cookies), so it stays shut here.
  document.cookie = "kgosi-count-visits=0; Path=/";
  const mk = async (tag: string, data: Record<string, unknown>) => {
    const s = await prisma.store.create({
      data: {
        slug: `gb-${tag}-${SUFFIX}`,
        name: `Grocer ${tag} ${SUFFIX}`,
        subscription: { create: { plan: "starter", status: "active", amountCents: 57500 } },
        ...data,
      },
    });
    storeIds.push(s.id);
    return s;
  };
  real = await mk("real", { kind: "Grocery", about: "Fresh daily." });
  clothes = await mk("tees", { kind: "Clothing" });
  held = await mk("held", { kind: "Grocery", status: "on_hold" });
  const aisle = await prisma.storeCategory.create({ data: { storeId: real.id, name: "Veg", icon: "not-an-icon", showInBar: false } });
  realAisle = aisle.id;
  await prisma.storeProduct.create({
    data: { storeId: real.id, slug: "eggs", name: "Eggs (6)", priceCents: 2964, stock: 9, soldBy: "each", unitAmount: 6, categoryId: aisle.id },
  });
  await prisma.storeCategory.create({ data: { storeId: clothes.id, name: "Tops" } });
});

afterEach(() => {
  cleanup();
  nav.path = "/";
});

afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
});

describe("price per kilo line", () => {
  const u = (priceCents: number, soldBy: string, unitAmount: number | null, unitApprox = false) => unitLine({ priceCents, soldBy, unitAmount, unitApprox });
  it("reads as each drawn line", () => {
    expect(u(4500, "kilo", 250)).toBe("R180/kg");
    expect(u(8900, "kilo", 7000)).toBe("R12.71/kg");
    expect(u(3500, "kilo", 2000)).toBe("R17.50/kg");
    expect(u(5400, "kilo", 2000)).toBe("R27/kg");
    expect(u(12900, "litre", 500)).toBe("R258/litre");
    expect(u(18900, "kilo", 3000, true)).toBe("about 3 kg");
    expect(u(2964, "each", 6)).toBe("R4.94 each");
    expect(u(3900, "each", null)).toBe("each");
  });
  it("says nothing it can't work out", () => {
    expect(u(100, "kilo", null)).toBeNull();
    expect(u(100, "litre", 0)).toBeNull();
    expect(u(100, "kilo", -5)).toBeNull();
    expect(u(100, "kilo", 2.5)).toBeNull();
    expect(u(100, "kilo", MAX_UNIT_AMOUNT + 1)).toBeNull();
    expect(u(100, "each", 1)).toBe("each");
    expect(u(100, "each", 4, true)).toBe("each");
    expect(u(100, "box", 3)).toBe("R0.33 each");
  });
  it("rounds rough amounts and names litres", () => {
    expect(u(100, "litre", 1000, true)).toBe("about 1 litre");
    expect(u(100, "litre", 1500, true)).toBe("about 1.5 litres");
    expect(u(100, "kilo", 2500, true)).toBe("about 2.5 kg");
    expect(thousandths(250)).toBe("0.25");
    expect(cardKicker("Fruit", "R180/kg")).toBe("Fruit · R180/kg");
    expect(cardKicker("Pantry", null)).toBe("Pantry");
  });
});

describe("grocery words and lists", () => {
  const aisles: GroceryAisle[] = [
    { id: "fv", name: "Fruit & veg", icon: "nutrition", showInBar: true, subs: [{ id: "f", name: "Fruit" }, { id: "v", name: "Vegetables" }] },
    { id: "pa", name: "Pantry", icon: "grocery", showInBar: true, subs: [] },
  ];
  const prod = (id: string, over: Partial<GroceryProduct>): GroceryProduct => ({
    id,
    slug: id,
    name: id,
    priceCents: 1000,
    compareAtCents: null,
    imageUrl: null,
    hoverImageUrl: null,
    galleryUrls: [],
    tag: "",
    category: "",
    stock: 10,
    createdAt: "2026-12-29T00:00:00.000Z",
    sizes: [],
    soldBy: "each",
    unitAmount: null,
    unitApprox: false,
    categoryId: null,
    subCategoryId: null,
    featured: false,
    ...over,
  });
  const items = [
    groceryItem(prod("apple", { categoryId: "fv", subCategoryId: "f", featured: true, priceCents: 3000, compareAtCents: 4000 }), aisles),
    groceryItem(prod("kale", { categoryId: "fv", subCategoryId: "v", stock: 0, priceCents: 500 }), aisles),
    groceryItem(prod("rice", { categoryId: "pa", subCategoryId: "f", featured: true }), aisles),
    groceryItem(prod("loose", { category: "  " }), aisles),
    groceryItem(prod("named", { category: "Snacks", categoryId: "gone" }), aisles),
  ];
  it("files each product under its sub-aisle, else its aisle, else its category", () => {
    expect(items.map((i) => i.group)).toEqual(["Fruit", "Veg", "Pantry", "Other", "Snacks"]);
    expect(items.map((i) => i.groupName)).toEqual(["Fruit", "Vegetables", "Pantry", "Other", "Snacks"]);
    expect(items[2].subId).toBeNull();
    expect(items[4].aisleId).toBeNull();
    expect(items[0].kicker).toBe("Fruit · each");
  });
  it("counts aisles and words them", () => {
    expect(aisleCounts(items)).toEqual(new Map([["fv", 2], ["pa", 1]]));
    expect(itemCount(1)).toBe("1 item");
    expect(itemCount(5)).toBe("5 items");
    expect(aisleTileCount(5, true)).toBe("5 items in the demo");
    expect(aisleTileCount(1, true)).toBe("1 item in the demo");
    expect(aisleTileCount(0, true)).toBe("Empty in the demo");
    expect(aisleTileCount(1, false)).toBe("1 product");
    expect(aisleTileCount(0, false)).toBe("0 products");
    expect(isGroceryKind(" Grocery ")).toBe(true);
    expect(isGroceryKind("Food")).toBe(false);
    expect(isGroceryKind(null)).toBe(false);
  });
  it("builds Popular this week and its chips", () => {
    const pop = popularItems(items);
    expect(pop.map((i) => i.id)).toEqual(["apple", "rice"]);
    expect(popularItems([items[1]])).toEqual([items[1]]);
    expect(popularChips("s", [...pop, items[3]])).toEqual([
      { label: "All (3)", href: "/s/aisles", on: true },
      { label: "Fruit (1)", href: "/s/aisles/fv?sub=f", on: false },
      { label: "Pantry (1)", href: "/s/aisles/pa", on: false },
      { label: "Other (1)", href: "/s/aisles", on: false },
    ]);
    expect(popularChips("s", [items[0], items[0]])[1].label).toBe("Fruit (2)");
  });
  it("builds sub-aisle chips with counts", () => {
    expect(subChips("s", aisles[0], items, "v")).toEqual([
      { label: "All (2)", href: "/s/aisles/fv", on: false },
      { label: "Fruit (1)", href: "/s/aisles/fv?sub=f", on: false },
      { label: "Vegetables (1)", href: "/s/aisles/fv?sub=v", on: true },
    ]);
    expect(subChips("s", aisles[0], items, null)[0].on).toBe(true);
    expect(aisleHref("s", "a b", "c")).toBe("/s/aisles/a%20b?sub=c");
  });
  it("sorts and filters an aisle", () => {
    const ids = (s: (typeof AISLE_SORTS)[number]["value"], f: (typeof AISLE_FILTERS)[number]["value"]) => sortAndFilter(items.slice(0, 3), s, f).map((i) => i.id);
    expect(ids("popular", "all")).toEqual(["apple", "kale", "rice"]);
    expect(ids("low", "all")).toEqual(["kale", "rice", "apple"]);
    expect(ids("high", "all")).toEqual(["apple", "rice", "kale"]);
    expect(ids("popular", "sale")).toEqual(["apple"]);
    expect(ids("popular", "stock")).toEqual(["apple", "rice"]);
    expect(ids("popular", "sale-stock")).toEqual(["apple"]);
  });
  it("searches names and groups for every word", () => {
    expect(searchItems(items, "po")).toEqual([]);
    expect(searchItems(items, "  ")).toEqual([]);
    expect(searchItems(items, "VEG kale").map((i) => i.id)).toEqual(["kale"]);
    expect(searchItems(items, "a".repeat(200)).length).toBe(0);
    expect(resultCount(1)).toBe("1 result");
    expect(resultCount(0)).toBe("0 results");
    expect(NO_RESULTS.title(" kale ")).toBe("No results for “kale”");
  });
});

describe("Kgosi demo: Grocery (migration)", () => {
  it("is a Grocery demo store with the drawn aisles, sub-aisles and products", async () => {
    const store = await prisma.store.findUniqueOrThrow({ where: { slug: DEMO }, include: { subscription: true } });
    expect(store).toMatchObject({ name: "Kgosi demo: Grocery", kind: "Grocery", isDemo: true, status: "open", usePlatformSandbox: true, colorPrimary: "#3E5A1E" });
    expect(store.subscription?.complimentary).toBe(true);
    const aisles = await prisma.storeCategory.findMany({ where: { storeId: store.id }, orderBy: { sortOrder: "asc" }, include: { subs: { orderBy: { sortOrder: "asc" } } } });
    expect(aisles.map((a) => a.name)).toEqual(["Fruit & veg", "Dairy & eggs", "Bakery", "Meat & fish", "Pantry", "Drinks", "Frozen", "Household"]);
    expect(aisles.map((a) => a.icon)).toEqual(["nutrition", "egg", "bakery_dining", "set_meal", "grocery", "local_drink", "ac_unit", "cleaning_services"]);
    expect(aisles[0].subs.map((s) => s.name)).toEqual(["Fruit", "Vegetables", "Salad and herbs"]);
    const products = await prisma.storeProduct.findMany({ where: { storeId: store.id }, orderBy: { sortOrder: "asc" } });
    expect(products.map((x) => [x.name, x.priceCents, x.compareAtCents])).toEqual([
      ["Seasonal fruit box", 18900, null],
      ["Strawberries", 4500, null],
      ["Potatoes (7 kg)", 8900, 9900],
      ["Red onions (2 kg)", 3500, null],
      ["Long-grain rice (2 kg)", 5400, null],
      ["Olive oil (500 ml)", 12900, null],
      ["Spanspek melon", 3900, null],
    ]);
    // Photos are served from the site (migration 20270101000000_grocery_demo_photos).
    expect(products.every((x) => x.imageUrl?.startsWith("/demo/grocery/"))).toBe(true);
  });
});

describe("the Kgosi home page's demo list", () => {
  it("lists Streetwear, Bakery, Beauty and Grocery in the drawn order, and none of the step 16 stores", async () => {
    expect(HOME_DEMO_ORDER).toEqual(["kgosi-demo-streetwear", "kgosi-demo-bakery", "kgosi-demo-beauty", "kgosi-demo-grocery"]);
    expect(DEMOS_NOT_ON_HOME).toEqual(["kgosi-demo-home-decor", "kgosi-demo-handmade-gifts", "kgosi-demo-kids-toys", "kgosi-demo-pet-supplies", "kgosi-demo-phone-accessories"]);
    const slugs = (await loadDemos()).map((d) => d.slug);
    expect(slugs).toEqual([...HOME_DEMO_ORDER]);
    for (const off of DEMOS_NOT_ON_HOME) expect(slugs).not.toContain(off);
  });

  it("draws the chips All (4) · Beauty (1) · Clothing (1) · Food (2), and the Grocery card under Food", async () => {
    const demos = await loadDemos();
    render(<DemoStoreGrid demos={demos} />);
    const section = document.getElementById("demo-stores") as HTMLElement;
    expect(within(section).getAllByRole("tab").map((t) => t.textContent?.replace(/\s+/g, ""))).toEqual(["All(4)", "Beauty(1)", "Clothing(1)", "Food(2)"]);
    expect(within(section).getByText("Food · Fresh fruit, veg and pantry basics.")).toBeInTheDocument();
    expect(within(section).queryByText(/^Grocery/)).toBeNull();
    // The store itself keeps its Grocery kind.
    expect((await prisma.store.findUnique({ where: { slug: "kgosi-demo-grocery" }, select: { kind: true } }))?.kind).toBe("Grocery");
    expect(homeKind("Clothing")).toBe("Clothing");
  });
});

describe("GA-home", () => {
  it("draws the hero, about band, Shop by aisle, Popular this week and the list band", async () => {
    const { container } = await inStore(DEMO, StoreHomePage(p(DEMO)));
    const main = container.querySelector("main")!;
    expect(within(main).getByText(GROCERY_KICKER)).toBeInTheDocument();
    expect(within(main).getByRole("heading", { level: 1, name: "Fresh fruit, veg and pantry basics." })).toBeInTheDocument();
    expect(within(main).getByText("This is a demo store to show what a grocery shop looks like on Kgosi.")).toBeInTheDocument();
    expect(within(main).getByText("Order by 11:00 for same-day delivery in Johannesburg. Test mode only, nothing is charged.")).toBeInTheDocument();
    expect(within(main).getByRole("link", { name: /Shop the collection/ }).getAttribute("href")).toBe(`/${DEMO}/aisles/demo_grocery_fruit-veg`);
    // GA-home's second hero button opens the recipes page.
    expect(within(main).getByRole("link", { name: "This week’s recipes" })).toHaveAttribute("href", `/${DEMO}/recipes`);
    // The drawn hero photo at 42% opacity, no drop card, no film button.
    const heroImg = main.querySelector("section")!.querySelector(":scope > img") as HTMLImageElement;
    expect(heroImg.getAttribute("src")).toBe("/demo/grocery/hero.webp");
    expect(heroImg.getAttribute("srcset")).toBeNull();
    expect(heroImg.style.opacity).toBe("0.42");
    expect(within(main).queryByText("Watch the film")).toBeNull();
    // Shop by aisle: eight tiles with the drawn counts.
    expect(within(main).getByRole("heading", { name: "Shop by aisle" })).toBeInTheDocument();
    const tiles = main.querySelectorAll(`a[href^="/${DEMO}/aisles/"]`);
    const tileText = [...tiles].map((t) => t.textContent).filter((t) => /demo/.test(t ?? ""));
    expect(tileText).toEqual([
      "nutritionFruit & veg5 items in the demo",
      "eggDairy & eggsEmpty in the demo",
      "bakery_diningBakeryEmpty in the demo",
      "set_mealMeat & fishEmpty in the demo",
      "groceryPantry2 items in the demo",
      "local_drinkDrinksEmpty in the demo",
      "ac_unitFrozenEmpty in the demo",
      "cleaning_servicesHouseholdEmpty in the demo",
    ]);
    expect(within(main).getAllByRole("link", { name: "All aisles" })[0]).toHaveAttribute("href", `/${DEMO}/aisles`);
    // Popular this week: the six ticked products with their price per kilo lines.
    expect(within(main).getByText("Index · 6 items")).toBeInTheDocument();
    expect(within(main).getByRole("heading", { name: "Popular this week" })).toBeInTheDocument();
    expect(within(main).getByRole("link", { name: "All (6)" })).toHaveAttribute("href", `/${DEMO}/aisles`);
    expect(within(main).getByRole("link", { name: "Fruit (2)" })).toHaveAttribute("href", `/${DEMO}/aisles/demo_grocery_fruit-veg?sub=demo_grocery_sub_fruit`);
    expect(within(main).getByRole("link", { name: "Veg (2)" })).toBeInTheDocument();
    expect(within(main).queryByRole("link", { name: "Vegetables (2)" })).toBeNull();
    expect(within(main).getByRole("link", { name: "Pantry (2)" })).toHaveAttribute("href", `/${DEMO}/aisles/demo_grocery_pantry`);
    const lines = cardLines(main);
    expect(lines).toHaveLength(6);
    for (const line of ["Fruit · about 3 kg", "Fruit · R180/kg", "Veg · R12.71/kg", "Veg · R17.50/kg", "Pantry · R27/kg", "Pantry · R258/litre"]) {
      expect(lines.some((l) => l?.includes(line))).toBe(true);
    }
    expect(within(main).getByText("Sold out")).toBeInTheDocument();
    expect(within(main).getByText("New")).toBeInTheDocument();
    expect(within(main).getByText("Sale")).toBeInTheDocument();
    // The list band in Grocery's words.
    expect(within(main).getByRole("heading", { name: GROCERY_LIST_WORDS.title })).toBeInTheDocument();
    expect(within(main).getByText(GROCERY_LIST_WORDS.text)).toBeInTheDocument();
  });

  it("frames a Grocery store with Aisles in the menu, the aisle bar and its footer", async () => {
    await inStore(DEMO, <p>inside</p>);
    expect(screen.getByRole("link", { name: "Aisles" })).toHaveAttribute("href", `/${DEMO}/aisles`);
    expect(screen.queryByRole("link", { name: "Shop" })).toBeNull();
    const bar = screen.getByRole("navigation", { name: "Aisles" });
    expect(within(bar).getAllByRole("link").map((a) => a.textContent)).toEqual([
      "menuAll aisles",
      "Fruit & veg",
      "Dairy & eggs",
      "Bakery",
      "Meat & fish",
      "Pantry",
      "Drinks",
      "Frozen",
      "Household",
    ]);
    // The footer as every GA drawing draws it; step 15 built its help and legal pages.
    expect(screen.getByRole("link", { name: "Delivery & returns" })).toHaveAttribute("href", "/kgosi-demo-grocery/shipping");
    expect(screen.getByRole("link", { name: "Contact" })).toHaveAttribute("href", "/kgosi-demo-grocery/contact");
    expect(screen.getByRole("link", { name: "FAQ" })).toHaveAttribute("href", "/kgosi-demo-grocery/faq");
    expect(screen.getByRole("link", { name: "POPIA" })).toHaveAttribute("href", "/kgosi-demo-grocery/data");
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/kgosi-demo-grocery/terms");
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/kgosi-demo-grocery/privacy");
    expect(screen.getByRole("link", { name: "Store runs on Kgosi" })).toHaveAttribute("href", "/");
    expect(screen.getAllByRole("link", { name: "Buy again" }).map((a) => a.getAttribute("href"))).toEqual(["/kgosi-demo-grocery/buy-again", "/kgosi-demo-grocery/buy-again"]);
    // Step 7: the header's person icon and the footer's Account both open the account page.
    expect(screen.getAllByRole("link", { name: "Account" }).map((a) => a.getAttribute("href"))).toEqual(["/kgosi-demo-grocery/account", "/kgosi-demo-grocery/account"]);
    // Recipes is on in the menu and the footer, pointing at the recipes page.
    const recipeLinks = screen.getAllByRole("link", { name: "Recipes" });
    expect(recipeLinks.length).toBe(2);
    for (const a of recipeLinks) expect(a).toHaveAttribute("href", `/${DEMO}/recipes`);
    expect(screen.getAllByRole("link", { name: "Wishlist" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Cart" })).toBeNull();
    // The search link's no-JavaScript address is the GA-search panel.
    expect(screen.getAllByRole("link", { name: "Search" })[0]).toHaveAttribute("href", `/${DEMO}/aisles#search`);
  });

  it("leaves out bands it has nothing for, and hidden aisles stay off the bar", async () => {
    const { container } = await inStore(real.slug, StoreHomePage(p(real.slug)));
    const main = container.querySelector("main")!;
    expect(within(main).getByText("1 product")).toBeInTheDocument();
    // Nothing ticked for Popular: every product shows.
    expect(within(main).getByText("Index · 1 item")).toBeInTheDocument();
    expect(cardLines(main)[0]).toContain("Veg · R4.94 each");
    // An icon outside the list draws the plain one.
    expect(within(main).getByText("category")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Veg" })).toBeNull();
    expect(main.querySelector("#about")?.textContent).toBe("");
    // No popular searches in a real store.
    fireEvent.click(screen.getAllByRole("link", { name: "Search" })[0]);
    expect(screen.queryByText("Popular")).toBeNull();
  });

  it("shows no aisle bands in an empty Grocery store", async () => {
    const empty = await prisma.store.create({ data: { slug: `gb-empty-${SUFFIX}`, name: "Empty", kind: "Grocery", subscription: { create: { plan: "starter", status: "active", amountCents: 1 } } } });
    storeIds.push(empty.id);
    const { container } = await show(await StoreHomePage(p(empty.slug)));
    expect(screen.queryByText("Shop by aisle")).toBeNull();
    expect(screen.queryByText("Popular this week")).toBeNull();
    expect(screen.getByRole("link", { name: /Shop the collection/ })).toHaveAttribute("href", `/${empty.slug}/aisles`);
    expect(container.querySelector("h1")?.textContent).toBe("The collection");
  });
});

describe("GA-search and GR-search-none", () => {
  it("opens over the page, finds as they type and says when nothing matches", async () => {
    await inStore(DEMO, <p>inside</p>);
    fireEvent.click(screen.getAllByRole("link", { name: "Search" })[0]);
    const dialog = screen.getByRole("dialog", { name: "Search" });
    const box = within(dialog).getByRole("searchbox", { name: "Search products" });
    expect(box).toHaveFocus();
    expect(box).toHaveAttribute("maxLength", "100");
    expect(within(dialog).getByText("Popular")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("button").map((b) => b.textContent).filter((t) => DEMO_POPULAR_SEARCHES.includes(t ?? ""))).toEqual(DEMO_POPULAR_SEARCHES);
    // Nothing typed yet: no results line.
    expect(within(dialog).queryByText(/results?$/)).toBeNull();
    fireEvent.change(box, { target: { value: "po" } });
    expect(within(dialog).getByText("1 result")).toBeInTheDocument();
    const hit = within(dialog).getByRole("link", { name: /Potatoes \(7 kg\)/ });
    expect(hit).toHaveAttribute("href", `/${DEMO}/p/potatoes-7kg`);
    expect(hit.textContent).toContain("Veg · R12.71/kg");
    // The full name still finds it.
    fireEvent.change(box, { target: { value: "vegetables" } });
    expect(within(dialog).getByRole("link", { name: /Potatoes \(7 kg\)/ })).toBeInTheDocument();
    expect(hit.textContent).toContain("R89");
    fireEvent.change(box, { target: { value: "kale" } });
    expect(within(dialog).getByText("0 results")).toBeInTheDocument();
    expect(within(dialog).getByText("No results for “kale”")).toBeInTheDocument();
    expect(within(dialog).getByText(NO_RESULTS.text)).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: /Browse everything in the shop/ })).toHaveAttribute("href", `/${DEMO}/aisles`);
    // A popular search fills the box.
    fireEvent.click(within(dialog).getByRole("button", { name: "Rice" }));
    expect(box).toHaveValue("Rice");
    expect(within(dialog).getByText("1 result")).toBeInTheDocument();
    // Submitting stays put; the close button, the scrim and Escape all close it.
    fireEvent.submit(within(dialog).getByRole("search"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close search" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getAllByRole("link", { name: "Search" })[0]);
    fireEvent.click(screen.getAllByRole("button", { name: "Close search" })[0]);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getAllByRole("link", { name: "Search" })[0]);
    fireEvent.keyDown(window, { key: "Enter" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes when a result or the browse link is followed", async () => {
    await inStore(DEMO, <p>inside</p>);
    fireEvent.click(screen.getAllByRole("link", { name: "Search" })[0]);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "melon" } });
    fireEvent.click(screen.getByRole("link", { name: /Spanspek melon/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getAllByRole("link", { name: "Search" })[0]);
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "zzz" } });
    fireEvent.click(screen.getByRole("link", { name: /Browse everything/ }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("GA-aisles", () => {
  it("lists every aisle as a tile, with All aisles underlined in the bar", async () => {
    nav.path = `/${DEMO}/aisles`;
    expect(aislesMetadata).toEqual({ title: "All aisles" });
    const { container } = await inStore(DEMO, StoreAislesPage(p(DEMO)));
    const main = container.querySelector("main")!;
    expect(within(main).getByText("Shop")).toBeInTheDocument();
    expect(within(main).getByRole("heading", { level: 1, name: "All aisles" })).toBeInTheDocument();
    expect(within(main).getByText(ALL_AISLES_LEAD)).toBeInTheDocument();
    expect(main.querySelectorAll(`a[href^="/${DEMO}/aisles/"]`)).toHaveLength(8);
    const bar = screen.getByRole("navigation", { name: "Aisles" });
    expect(within(bar).getByRole("link", { name: "All aisles" })).toHaveAttribute("aria-current", "page");
  });

  it("shows the shop skeleton while it loads", async () => {
    const { container } = await show(<AislesLoading />);
    expect(container.firstChild).not.toBeNull();
  });

  it("is not found in other store kinds or missing stores, and blank on hold", async () => {
    expect(await notFoundOf(StoreAislesPage(p(clothes.slug)))).toContain("404");
    expect(await notFoundOf(StoreAislesPage(p(`nope-${SUFFIX}`)))).toContain("404");
    expect(await StoreAislesPage(p(held.slug))).toBeNull();
  });
});

describe("GA-aisle", () => {
  it("draws the breadcrumb, count, sub-aisle chips, Sort, Filter and the grid", async () => {
    nav.path = `/${DEMO}/aisles/demo_grocery_fruit-veg`;
    expect(await aisleMetadata(pa(DEMO, "demo_grocery_fruit-veg"))).toEqual({ title: "Fruit & veg" });
    const { container } = await inStore(DEMO, StoreAislePage(pa(DEMO, "demo_grocery_fruit-veg")));
    const main = container.querySelector("main")!;
    expect(within(main).getByRole("link", { name: "Aisles" })).toHaveAttribute("href", `/${DEMO}/aisles`);
    expect(main.textContent).toContain("Aisles / Fruit & veg");
    expect(within(main).getByText("Aisle · 5 items")).toBeInTheDocument();
    expect(within(main).getByRole("heading", { level: 1, name: "Fruit & veg" })).toBeInTheDocument();
    const chips = ["All (5)", "Fruit (3)", "Vegetables (2)", "Salad and herbs (0)"].map((n) => within(main).getByRole("link", { name: n }));
    expect(chips[0]).toHaveAttribute("aria-current", "page");
    expect(chips[1]).not.toHaveAttribute("aria-current");
    expect(within(main).getByText(PER_KILO_NOTE)).toBeInTheDocument();
    expect(cardLines(main).map((l) => l?.replace(/R\d+.*$/, "").trim())).toHaveLength(5);
    expect(cardLines(main).some((l) => l?.includes("Fruit · each"))).toBe(true);
    // The bar underlines this aisle.
    const bar = screen.getByRole("navigation", { name: "Aisles" });
    expect(within(bar).getByRole("link", { name: "Fruit & veg" })).toHaveAttribute("aria-current", "page");
    // Sort and Filter, drawn boxes over real selects.
    const sort = within(main).getByRole("combobox", { name: "Sort" });
    expect(sort.closest("label")?.textContent).toContain("Most popular");
    fireEvent.change(sort, { target: { value: "high" } });
    expect(sort.closest("label")?.textContent).toContain("Price, high to low");
    expect(cardLines(main)[0]).toContain("Seasonal fruit box");
    const filter = within(main).getByRole("combobox", { name: "Filter" });
    fireEvent.change(filter, { target: { value: "sale-stock" } });
    expect(filter.closest("label")?.textContent).toContain("On sale, in stock");
    expect(cardLines(main)).toHaveLength(1);
    expect(cardLines(main)[0]).toContain("Potatoes");
  });

  it("shows one sub-aisle, and says so when a filter leaves nothing", async () => {
    const { container } = await show(await StoreAislePage(pa(DEMO, "demo_grocery_fruit-veg", "demo_grocery_sub_vegetables")));
    expect(screen.getByRole("link", { name: "Vegetables (2)" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("Aisle · 5 items")).toBeInTheDocument();
    expect(cardLines(container)).toHaveLength(2);
    fireEvent.change(screen.getByRole("combobox", { name: "Filter" }), { target: { value: "stock" } });
    fireEvent.change(screen.getByRole("combobox", { name: "Sort" }), { target: { value: "low" } });
    expect(cardLines(container)[0]).toContain("Red onions");
    cleanup();
    await show(await StoreAislePage(pa(DEMO, "demo_grocery_fruit-veg", "demo_grocery_sub_salad-herbs")));
    expect(screen.getByText(NOTHING_MATCHES)).toBeInTheDocument();
    cleanup();
    // A sub-aisle that isn't this aisle's shows All.
    await show(await StoreAislePage(pa(DEMO, "demo_grocery_fruit-veg", "demo_grocery_sub_none")));
    expect(screen.getByRole("link", { name: "All (5)" })).toHaveAttribute("aria-current", "page");
  });

  it("says an empty aisle is empty, and leaves out chips without sub-aisles", async () => {
    await show(await StoreAislePage(pa(DEMO, "demo_grocery_bakery")));
    expect(screen.getByText("Aisle · 0 items")).toBeInTheDocument();
    expect(screen.getByText("Empty in the demo")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^All \(/ })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    cleanup();
    await show(await StoreAislePage(pa(real.slug, realAisle)));
    expect(screen.getByText("Aisle · 1 item")).toBeInTheDocument();
  });

  it("is not found for another store's aisle, other kinds and bad addresses, and blank on hold", async () => {
    expect(await notFoundOf(StoreAislePage(pa(real.slug, "demo_grocery_bakery")))).toContain("404");
    expect(await notFoundOf(StoreAislePage(pa(clothes.slug, "x")))).toContain("404");
    expect(await notFoundOf(StoreAislePage(pa(DEMO, "%E0%A4%A")))).toContain("404");
    expect(await aisleMetadata(pa(DEMO, "nope"))).toEqual({});
    const heldAisle = await prisma.storeCategory.create({ data: { storeId: held.id, name: "Veg" } });
    expect(await StoreAislePage(pa(held.slug, heldAisle.id))).toBeNull();
  });
});

describe("other stores keep their look", () => {
  it("keeps Shop in the menu and the original footer", () => {
    expect(storeNav("s", ["A", "B"])).toEqual([
      { label: "Shop", href: "/s/shop" },
      { label: "A", href: "/s/shop?category=A" },
      { label: "B", href: "/s/shop?category=B" },
    ]);
    const contact = { email: "a@b.test", whatsapp: null, instagram: null, facebook: null };
    expect(storeFooterColumns("s", contact)[0].items.map((i) => i.label)).toEqual(["Shop all", "Wishlist", "Cart"]);
    expect(storeFooterColumns("s", contact)[1].items[0].label).toBe("Shipping & returns");
    expect(storeFooterColumns("s", contact, { grocery: true })[0].items.map((i) => i.label)).toEqual(["All aisles", "Recipes", "Buy again", "Wishlist"]);
    const all = { footerRecipes: true, footerBuyAgain: true, footerFaq: true, footerAccount: true, menuRecipes: true, menuBuyAgain: true, heroRecipes: true, nextDelivery: true };
    expect(storeFooterColumns("s", contact, { grocery: true, hasAbout: true, shown: all }).map((c) => [c.heading, c.items.map((i) => i.label)])).toEqual([
      ["Shop", ["All aisles", "Recipes", "Buy again", "Wishlist"]],
      ["Help", ["Delivery & returns", "Contact", "FAQ"]],
      ["Brand", ["About", "Account"]],
    ]);
    expect(storeNav("s", [], true, all).map((l) => l.label)).toEqual(["Aisles", "Recipes", "Buy again"]);
    expect(storeNav("s", [], true).map((l) => l.label)).toEqual(["Aisles", "Recipes", "Buy again"]);
    expect(storeNav("s", [], true)[2].href).toBe("/s/buy-again");
    expect(Object.entries(GROCERY_SHOWN).filter(([, v]) => v).map(([k]) => k).sort()).toEqual(["footerAccount", "footerBuyAgain", "footerFaq", "footerRecipes", "heroRecipes", "menuBuyAgain", "menuRecipes", "nextDelivery"]);
    expect(storeSearchHref("s", true)).toBe("/s/aisles#search");
    expect(storeSearchHref("s")).toBe("/s/shop#search");
    expect(cardGroupLabel("Vegetables")).toBe("Veg");
    expect(cardGroupLabel("Fruit")).toBe("Fruit");
    expect(storeFooterColumns("s", contact, { open: false, grocery: true }).map((c) => c.heading)).toEqual(["Help"]);
  });

  it("opens the search panel when a Grocery page is reached at #search", async () => {
    window.history.replaceState(null, "", "#search");
    try {
      await inStore(DEMO, <p>inside</p>);
      expect(screen.getByRole("searchbox", { name: "Search products" })).toBeInTheDocument();
    } finally {
      window.history.replaceState(null, "", window.location.pathname);
    }
  });

  it("keeps a clothing store's layout without the aisle bar", async () => {
    await inStore(clothes.slug, <p>inside</p>);
    expect(screen.getByRole("link", { name: "Shop" })).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Categories" })).toBeNull();
    expect(screen.getAllByRole("link", { name: "Search" })[0]).toHaveAttribute("href", `/${clothes.slug}/shop#search`);
  });

  it("keeps the original list band and hero unless asked", async () => {
    await show(<StoreNewsletter storeName="S" action={async () => ({ done: false })} />);
    expect(screen.getByRole("heading", { name: "Early access to every drop" })).toBeInTheDocument();
    cleanup();
    const { container } = await show(<Hero title="T" text="x" secondary={null} aside={null} />);
    const section = container.querySelector("section")!;
    expect(section.style.minHeight).toBe("600px");
    expect(section.querySelector("img")).not.toBeNull();
    cleanup();
    const { container: c2 } = await show(<Hero image={null} canvas="red" minHeight="var(--x)" title="T" text="x" secondary={null} aside={null} />);
    expect(c2.querySelector("img")).toBeNull();
    expect(c2.querySelector("section")!.style.background).toBe("red");
  });
});
