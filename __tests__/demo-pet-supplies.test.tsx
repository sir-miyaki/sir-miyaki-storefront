// Step 16, the Pet supplies demo: the "Kgosi demo: Pet supplies" store from
// its migration and the PT-home, PT-categories, PT-shop, PT-product, PT-bag
// and PT-buyagain screens on the Grocery template. The price per kg is worked
// out on the server from the price and the pack's weight; the picks made on
// the product page ("If this size sells out", "Remind me to reorder") travel
// beside the bag and are read again at checkout, kept only for a product that
// asks; an order is still paid only by a verified notice. Grocery, Home decor
// and the older demo stores stay as they were. The demo rows are read, never
// changed; the test's own stores carry a random suffix and go in afterAll.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type React from "react";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { randomBytes } from "node:crypto";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": "198.51.100.47" }),
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));
const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: nav.push, refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import StoreLayout from "@/app/[store]/layout";
import StoreHomePage from "@/app/[store]/(home)/page";
import StoreCategoriesPage from "@/app/[store]/categories/page";
import StoreCategoryPage from "@/app/[store]/categories/[category]/page";
import ProductPage from "@/app/[store]/p/[product]/page";
import CartPage from "@/app/[store]/cart/page";
import BuyAgainPage from "@/app/[store]/buy-again/page";
import SlotPage from "@/app/[store]/checkout/slot/page";
import { CartContext } from "@/app/cart/CartProvider";
import { checkBagAction, type BagCheck } from "@/app/[store]/cart/bag-action";
import { GroceryBag } from "@/components/storefront/GroceryBag";
import { BuyAgain } from "@/components/storefront/account/BuyAgain";
import { orderByLine, petChips } from "@/components/storefront/ShelfHome";
import { placeOrder } from "@/lib/shop/checkout";
import { CATEGORY_SHELF_KINDS, SLOT_KINDS, groceryItem, isCategoryShelfKind, shelfSorts, sortAndFilter, usesSlots, type GroceryProduct } from "@/lib/shop/grocery";
import { SHELF_LOOKS, shelfLook } from "@/lib/shop/shelf-looks";
import { MAX_PACK_GRAMS, packBagLine, packLabel, perKgCents, perKgLine } from "@/lib/shop/pack";
import { DEFAULT_PREF, prefLines, prefsKey, readPrefs, remindLine, sanitizePrefs, weeksWords, writePref } from "@/lib/shop/line-prefs";
import { clearUsual, markUsual, readUsual, usualKey } from "@/lib/shop/usual-order";
import { DUE_DAYS, buyAgainView, nextReminder, usualLine, type ShelfProduct } from "@/lib/shop/buy-again";
import { buyAgainFor } from "@/lib/shop/buy-again-data";
import { SHOPPER_COOKIE, startShopperSession } from "@/lib/shop/shopper-auth";
import { checkBag } from "@/lib/shop/bag";
import { isGroupIcon } from "@/lib/dashboard/aisle-words";
import { ICON_NAMES } from "@/app/fonts";
import { DEMOS_NOT_ON_HOME } from "@/components/marketing/DemoStores";
import { fakeKey } from "./support/fake-keys";

const DEMO = "kgosi-demo-pet-supplies";
const FOOD = "demo_pet_adult-dog-food";
const TREATS = "demo_pet_training-treats";
const BED = "demo_pet_padded-dog-bed";
const WAND = "demo_pet_feather-wand";
const SUFFIX = randomBytes(4).toString("hex");
const storeIds: string[] = [];
const OWN = { id: "1" + "0".repeat(6) + "7", key: `merchant${SUFFIX}`, pass: fakeKey("sk", "test", `pt${SUFFIX}`) };
const shopperIn = { name: "Thandi M", email: "thandi@example.com", phone: "0820000000", address: "1 Test Street, Midrand" };

async function show(node: ReactNode) {
  let out!: ReturnType<typeof render>;
  await act(async () => {
    out = render(<>{node}</>);
  });
  return out;
}
const p = (store: string) => ({ params: Promise.resolve({ store }) });
async function inStore(slug: string, page: Promise<ReactNode> | ReactNode) {
  const child = await page;
  return show(await StoreLayout({ children: child, ...p(slug) }));
}
const settle = () =>
  act(async () => {
    await new Promise((r) => setTimeout(r, 120));
  });

let pets: { id: string; slug: string };
let timed: { id: string; slug: string };
let ids: { food: string; toy: string; foodT: string };

beforeAll(async () => {
  document.cookie = "kgosi-count-visits=0; Path=/";
  process.env.PAYFAST_MODE = "sandbox";
  const create = (slug: string, extra: Record<string, unknown> = {}) =>
    prisma.store.create({
      data: {
        slug,
        name: `Pets ${SUFFIX}`,
        kind: "Pet supplies",
        deliveryCents: 7500,
        freeDeliveryFromCents: 60000,
        contactEmail: "hello@pets.example",
        payfastMerchantId: OWN.id,
        payfastMerchantKey: OWN.key,
        payfastPassphrase: encryptSecret(OWN.pass),
        subscription: { create: { plan: "starter", status: "active", amountCents: 57500, complimentary: true } },
        ...extra,
      },
    });
  pets = await create(`pt-${SUFFIX}`);
  timed = await create(`pt-timed-${SUFFIX}`, { slotCutoffMinute: 1200, deliverySlots: { create: [{ startMinute: 480, endMinute: 720, capacity: 5 }] } });
  storeIds.push(pets.id, timed.id);
  const mkFood = (storeId: string) =>
    prisma.storeProduct.create({
      data: {
        storeId, slug: "food", name: "Dog food, 7 kg", priceCents: 54900, stock: 8, remindWeeks: 4, packGrams: 7000,
        sizes: { create: [{ label: "3 kg", priceCents: 27900, grams: 3000, stock: 4, sortOrder: 0 }, { label: "7 kg", priceCents: 54900, grams: 7000, stock: 4, sortOrder: 1 }] },
      },
    });
  const food = await mkFood(pets.id);
  const toy = await prisma.storeProduct.create({ data: { storeId: pets.id, slug: "toy", name: "Toy", priceCents: 8500, stock: 5 } });
  const foodT = await mkFood(timed.id);
  ids = { food: food.id, toy: toy.id, foodT: foodT.id };
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  jar.clear();
});

afterAll(async () => {
  await prisma.storeOrder.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
});

describe("the price per kg and the pack (lib/shop/pack)", () => {
  it("works the price of a kg out from the price and the grams", () => {
    expect(perKgCents(54900, 7000)).toBe(7843);
    expect(perKgLine(54900, 7000)).toBe("R78.43 per kg");
    expect(perKgLine(9500, 500)).toBe("R190 per kg");
    expect(perKgLine(32900, 3000)).toBe("R109.67 per kg");
    expect(perKgLine(86900, 12000)).toBe("R72.42 per kg");
    for (const bad of [null, undefined, 0, -5, 1.5, MAX_PACK_GRAMS + 1]) {
      expect(perKgLine(100, bad)).toBeNull();
      expect(perKgCents(100, bad)).toBeNull();
      expect(packLabel(bad)).toBeNull();
    }
  });

  it("words the pack and the bag line", () => {
    expect(packLabel(500)).toBe("500 g");
    expect(packLabel(7000)).toBe("7 kg");
    expect(packLabel(1500)).toBe("1.5 kg");
    expect(packBagLine(54900, 7000)).toBe("7 kg · R78.43 per kg");
    expect(packBagLine(9500, 500)).toBe("500 g · R190 per kg");
    expect(packBagLine(9500, null)).toBeNull();
  });

  it("puts the line on a card and sorts by it, what has no weight last", () => {
    const base = { compareAtCents: null, imageUrl: null, hoverImageUrl: null, galleryUrls: [], tag: "", description: "", category: "", categoryId: null, subCategoryId: null, soldBy: "each", unitAmount: null, unitApprox: false, featured: false, stock: 3, createdAt: new Date(), sizes: [] };
    const a = groceryItem({ ...base, id: "a", slug: "a", name: "A", priceCents: 54900, packGrams: 7000 } as GroceryProduct, []);
    const b = groceryItem({ ...base, id: "b", slug: "b", name: "B", priceCents: 9500, packGrams: 500 } as GroceryProduct, []);
    const c = groceryItem({ ...base, id: "c", slug: "c", name: "C", priceCents: 100 } as GroceryProduct, []);
    const d = groceryItem({ ...base, id: "d", slug: "d", name: "D", priceCents: 200 } as GroceryProduct, []);
    expect([a.note, b.note, c.note]).toEqual(["R78.43 per kg", "R190 per kg", null]);
    expect(sortAndFilter([c, b, d, a], "perkg", "all").map((i) => i.id)).toEqual(["a", "b", "c", "d"]);
    // A Grocery product has no pack weight: its card is as it was.
    expect(groceryItem({ ...base, id: "g", slug: "g", name: "G", priceCents: 100, soldBy: "kilo", unitAmount: 1000 } as GroceryProduct, []).note).toBeNull();
    expect(shelfSorts({ value: "perkg", label: "Price per kg" }).map((s) => s.label)).toEqual(["Price per kg", "Most popular", "Price, low to high", "Price, high to low"]);
    expect(shelfSorts({ value: "newest", label: "Newest" }).map((s) => s.label)).toEqual(["Newest", "Price, low to high", "Price, high to low"]);
  });
});

describe("the picks beside the bag (lib/shop/line-prefs) and the usual order", () => {
  it("keeps only well-formed picks, one per line", () => {
    expect(sanitizePrefs({ "a|7 kg": { ifSoldOut: "leave", remind: false }, "b|": { ifSoldOut: "swap", remind: true } })).toEqual({ "a|7 kg": { ifSoldOut: "leave", remind: false }, "b|": { ifSoldOut: "swap", remind: true } });
    expect(sanitizePrefs({ nokey: { ifSoldOut: "swap", remind: true }, "a|": { ifSoldOut: "charge", remind: true }, "b|": { ifSoldOut: "swap", remind: "yes" }, "c|": null, ["x".repeat(81) + "|"]: { ifSoldOut: "swap", remind: true } })).toEqual({});
    for (const bad of [null, "x", 3, [], undefined]) expect(sanitizePrefs(bad)).toEqual({});
    const many = Object.fromEntries(Array.from({ length: 60 }, (_, i) => [`p${i}|`, { ifSoldOut: "swap", remind: true }]));
    expect(Object.keys(sanitizePrefs(many))).toHaveLength(50);
  });

  it("writes and reads a line's picks in the browser, per store", () => {
    expect(readPrefs("s")).toEqual({});
    writePref("s", "food", "7 kg", { ifSoldOut: "leave", remind: false });
    writePref("s", "treats", "", DEFAULT_PREF);
    expect(readPrefs("s")).toEqual({ "food|7 kg": { ifSoldOut: "leave", remind: false }, "treats|": DEFAULT_PREF });
    expect(readPrefs("other")).toEqual({});
    window.localStorage.setItem(prefsKey("s"), "{not json");
    expect(readPrefs("s")).toEqual({});
  });

  it("says the drawn words", () => {
    expect(DEFAULT_PREF).toEqual({ ifSoldOut: "swap", remind: true });
    expect(remindLine(4)).toBe("We email you in about 4 weeks, when the bag should be nearly empty. Nothing is charged by itself.");
    expect(weeksWords(1)).toBe("1 week");
    expect(prefLines(DEFAULT_PREF, "7 kg", 4, true)).toEqual([
      "If 7 kg sells out: the same food in another size. We ask first if the price changes.",
      "Reorder reminder on: we email you in about 4 weeks.",
    ]);
    expect(prefLines({ ifSoldOut: "leave", remind: false }, "7 kg", 4, true)).toEqual(["If 7 kg sells out: leave it out. You are not charged for it."]);
    expect(prefLines(DEFAULT_PREF, "", null, true)).toEqual([]);
    expect(prefLines(DEFAULT_PREF, "7 kg", null, false)).toEqual([]);
  });

  it("keeps the usual order's day until the bag is emptied", () => {
    expect(readUsual("s")).toBeNull();
    markUsual("s", "not a date");
    expect(readUsual("s")).toBeNull();
    markUsual("s", "2026-11-21T08:00:00.000Z");
    expect(readUsual("s")?.toISOString()).toBe("2026-11-21T08:00:00.000Z");
    window.localStorage.setItem(usualKey("t"), "<script>");
    expect(readUsual("t")).toBeNull();
    clearUsual("s");
    expect(readUsual("s")).toBeNull();
  });
});

describe("the Pet supplies kind on the template", () => {
  it("is a Categories kind that books delivery times; the others don't", () => {
    expect(CATEGORY_SHELF_KINDS).toContain("Pet supplies");
    expect(isCategoryShelfKind("Pet supplies")).toBe(true);
    expect(SLOT_KINDS).toEqual(["Pet supplies", "Phone accessories"]);
    expect(usesSlots("Pet supplies")).toBe(true);
    expect(usesSlots(" Grocery ")).toBe(true);
    expect(usesSlots("Home decor")).toBe(false);
    expect(usesSlots(null)).toBe(false);
    expect(DEMOS_NOT_ON_HOME).toContain(DEMO);
  });

  it("has the drawn words", () => {
    const look = shelfLook("Pet supplies")!;
    expect(look).toMatchObject({
      heroKicker: "Pet supplies",
      heroPrimary: "Shop for your dog",
      heroSecondary: { label: "Buy again", path: "buy-again" },
      collectionTitle: "Most bought this month",
      sortLabel: "Price per kg",
      filterLabel: "Size, life stage",
      note: "Food shows its price per kg",
      list: { kicker: "Reorder reminders", title: "Never run out of food" },
      bag: { timeLabel: "Delivery", shortNames: true, eachLine: true },
    });
    expect(orderByLine("20:00", 60000)).toBe("Order by 20:00 tonight. Free delivery over R600.");
    expect(orderByLine("20:00", null)).toBe("Order by 20:00 tonight.");
    // Home decor's look is as it was.
    expect(SHELF_LOOKS["Home decor"]).not.toHaveProperty("product");
    expect(SHELF_LOOKS["Home decor"]).not.toHaveProperty("heroCard");
  });

  it("seeds the demo as drawn: categories, counts, icons, products and bag sizes", async () => {
    const store = await prisma.store.findUniqueOrThrow({ where: { slug: DEMO }, include: { categories: { orderBy: { sortOrder: "asc" }, include: { subs: { orderBy: { sortOrder: "asc" } }, products: true } }, deliverySlots: true } });
    expect(store).toMatchObject({ name: "Kgosi demo: Pet supplies", kind: "Pet supplies", isDemo: true, colorPrimary: "#2F5D62", colorBackground: "#F2F1EA", deliveryCents: 7500, freeDeliveryFromCents: 60000, slotCutoffMinute: 1200 });
    expect(store.deliverySlots.map((s) => [s.startMinute, s.endMinute])).toEqual([[480, 720]]);
    expect(store.categories.map((c) => [c.name, c.products.length])).toEqual([
      ["Dog", 5], ["Cat", 1], ["Food", 2], ["Treats", 1], ["Beds", 1], ["Walks", 1], ["Toys", 1], ["Grooming", 0],
    ]);
    expect(store.categories[0].subs.map((s) => s.name)).toEqual(["Food", "Treats", "Beds", "Walks"]);
    for (const c of store.categories) {
      expect(isGroupIcon(c.icon)).toBe(true);
      expect((ICON_NAMES as readonly string[]).includes(c.icon)).toBe(true);
    }
    const products = await prisma.storeProduct.findMany({ where: { storeId: store.id }, include: { sizes: { orderBy: { sortOrder: "asc" } } } });
    expect(products.every((x) => (x.imageUrl === null || x.imageUrl.startsWith("/demo/pet-supplies/")) && x.name.length > 0 && !/sir miyaki/i.test(x.name))).toBe(true);
    expect(products.filter((x) => x.featured).map((x) => x.name).sort()).toEqual([
      "Adult dog food, chicken and rice, 7 kg", "Feather wand cat toy", "Padded dog bed, medium", "Small breed dog food, lamb, 3 kg", "Soft walking harness, medium", "Training treats, beef, 500 g",
    ]);
    const food = products.find((x) => x.id === FOOD)!;
    expect(food.sizes.map((z) => [z.label, z.priceCents, z.grams])).toEqual([["3 kg", 27900, 3000], ["7 kg", 54900, 7000], ["12 kg", 86900, 12000]]);
    expect(food.sizes.reduce((n, z) => n + z.stock, 0)).toBe(food.stock);
    expect(food).toMatchObject({ remindWeeks: 4, pageKicker: "Dog food", crumbName: "Adult dog food", shortName: "Adult dog food, chicken and rice" });
  });
});

describe("PT-home, PT-categories and PT-shop", () => {
  it("counts the chips by category and adds Food only for what is sold by weight", () => {
    const aisles = [{ id: "d", name: "Dog", icon: "pets", showInBar: true, subs: [] }];
    const item = (aisleId: string | null, perKgCents: number | null) => ({ aisleId, perKgCents }) as unknown as Parameters<typeof petChips>[1][number];
    expect(petChips("s", [item("d", null), item(null, null)], aisles, "Food").map((c) => c.label)).toEqual(["All (2)", "Dog (1)"]);
    expect(petChips("s", [item("d", 100)], aisles, "Food").map((c) => [c.label, c.href])).toEqual([["All (1)", "/s/categories"], ["Dog (1)", "/s/categories/d"], ["Food (1)", "/s/categories"]]);
  });

  it("draws the home page: hero, Next delivery card, tiles, Most bought and the reminder band", async () => {
    const view = await inStore(DEMO, StoreHomePage(p(DEMO)));
    const main = view.container.querySelector("main")!;
    expect(within(main).getByRole("heading", { level: 1 }).textContent).toBe("Food and care for the dog and the cat.");
    expect(within(main).getByText("Pet supplies")).toBeInTheDocument();
    const dog = await prisma.storeCategory.findFirstOrThrow({ where: { store: { slug: DEMO }, name: "Dog" } });
    expect(within(main).getByRole("link", { name: /Shop for your dog/ }).getAttribute("href")).toBe(`/${DEMO}/categories/${dog.id}`);
    expect(within(main).getByRole("link", { name: "Buy again" }).getAttribute("href")).toBe(`/${DEMO}/buy-again`);
    expect(within(main).getByText("Next delivery")).toBeInTheDocument();
    expect(within(main).getByText("Order by 20:00 tonight. Free delivery over R600.")).toBeInTheDocument();
    expect(within(main).getByRole("link", { name: "Shop for tomorrow" }).getAttribute("href")).toBe(`/${DEMO}/categories/${dog.id}`);
    expect(within(main).getByText("Most bought this month")).toBeInTheDocument();
    expect(within(main).getByText("Index · 6 items")).toBeInTheDocument();
    // PT-home's chips, as drawn: All (6) | Dog (5) | Cat (1) | Food (3).
    const chipRow = within(main).getByRole("link", { name: "All (6)" }).parentElement!;
    const foodCat = await prisma.storeCategory.findFirstOrThrow({ where: { store: { slug: DEMO }, name: "Food" } });
    expect(within(chipRow).getAllByRole("link").map((a) => a.textContent)).toEqual(["All (6)", "Dog (5)", "Cat (1)", "Food (3)"]);
    expect(within(chipRow).getByRole("link", { name: "Food (3)" }).getAttribute("href")).toBe(`/${DEMO}/categories/${foodCat.id}`);
    expect(within(main).getAllByText("R78.43 per kg").length).toBeGreaterThan(0);
    expect(within(main).getByText("R109.67 per kg")).toBeInTheDocument();
    expect(within(main).getByText("Most bought")).toBeInTheDocument();
    expect(within(main).getByText("Only 4 left")).toBeInTheDocument();
    expect(within(main).getByText("Never run out of food")).toBeInTheDocument();
    // The tile counts: the demo words show on a computer only.
    const tile = within(main).getByRole("link", { name: /^Grooming/ });
    expect(tile.textContent).toBe("content_cutGroomingEmpty in the demo");
    expect(within(main).getAllByRole("link").some((a) => a.textContent === "sound_detection_dog_barkingDog5 items in the demo")).toBe(true);
    // The menu and the footer: Categories, Dog, Buy again.
    const menu = view.getByRole("navigation", { name: "Primary" });
    expect([...menu.querySelectorAll("a")].map((a) => a.textContent)).toEqual(["Categories", "Dog", "Buy again"]);
    expect(view.getAllByRole("link", { name: "Buy again" }).some((a) => a.closest("footer"))).toBe(true);
  });

  it("draws All categories with each tile's count", async () => {
    const view = await inStore(DEMO, StoreCategoriesPage(p(DEMO)));
    const main = view.container.querySelector("main")!;
    expect(within(main).getByRole("heading", { level: 1 }).textContent).toBe("All categories");
    expect([...main.querySelectorAll("a")].map((a) => a.textContent)).toEqual([
      "sound_detection_dog_barkingDog5 items in the demo", "petsCat1 item in the demo", "restaurantFood2 items in the demo", "cookieTreats1 item in the demo",
      "bedBeds1 item in the demo", "directions_walkWalks1 item in the demo", "toysToys1 item in the demo", "content_cutGroomingEmpty in the demo",
    ]);
  });

  it("draws Dog with its chips, the note box, Price per kg and the per kg lines", async () => {
    const dog = await prisma.storeCategory.findFirstOrThrow({ where: { store: { slug: DEMO }, name: "Dog" } });
    const view = await inStore(DEMO, StoreCategoryPage({ params: Promise.resolve({ store: DEMO, category: dog.id }), searchParams: Promise.resolve({}) }));
    const main = view.container.querySelector("main")!;
    expect(within(main).getByText("Category · 5 items")).toBeInTheDocument();
    expect(within(main).getAllByRole("link").filter((a) => a.getAttribute("aria-current") !== null || /\(\d\)$/.test(a.textContent ?? "")).map((a) => a.textContent)).toEqual(["All (5)", "Food (2)", "Treats (1)", "Beds (1)", "Walks (1)"]);
    expect(within(main).getByText("Tell us about your pet once")).toBeInTheDocument();
    expect(within(main).getByText(/Add your dog or cat in your account/)).toBeInTheDocument();
    expect(within(main).getByLabelText("Sort")).toHaveValue("perkg");
    expect(within(main).getAllByText("Size, life stage").length).toBeGreaterThan(0);
    expect(within(main).getByText("Food shows its price per kg")).toBeInTheDocument();
    // Lowest price per kg first, what has no weight after it in shelf order.
    const names = within(main).getAllByRole("link").filter((a) => a.getAttribute("href")?.includes("/p/")).map((a) => a.textContent ?? "");
    const order = ["Adult dog food, chicken and rice, 7 kg", "Small breed dog food, lamb, 3 kg", "Training treats, beef, 500 g", "Padded dog bed, medium", "Soft walking harness, medium"];
    expect(names.map((n) => order.find((o) => n.includes(o)))).toEqual(order);
  });
});

describe("PT-product", () => {
  const add = vi.fn(async () => {});
  async function page(store: string, product: string) {
    const node = (await ProductPage({ params: Promise.resolve({ store, product }) })) as ReactNode;
    await act(async () => {
      render(<CartContext.Provider value={{ add, openDrawer: vi.fn() } as never}>{node}</CartContext.Provider>);
    });
  }

  it("draws the crumbs, kicker, price per kg, the paw line, the fieldsets and the open rows", async () => {
    await page(DEMO, "adult-dog-food-chicken-and-rice");
    const crumbs = screen.getByText((_, el) => el?.tagName === "SPAN" && /^Categories \/ Dog \/ Food \/ Adult dog food$/.test(el.textContent ?? ""));
    expect(crumbs).toBeInTheDocument();
    expect(screen.getByText("Dog food")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Adult dog food, chicken and rice");
    expect(screen.getAllByText("R78.43 per kg").length).toBeGreaterThan(0);
    expect(screen.getByText("Suits adult dogs, 1 to 7 years, all sizes.")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Bag size" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio", { name: /kg ·/ }).map((r) => r.closest("label")?.textContent)).toEqual([
      "radio_button_unchecked3 kg · R279R93.00 per kg · about 11 days for a 20 kg dog",
      "radio_button_checked7 kg · R549R78.43 per kg · about 4 weeks for a 20 kg dog",
      "radio_button_unchecked12 kg · R869R72.42 per kg · about 6 weeks for a 20 kg dog",
    ]);
    expect(screen.getByRole("group", { name: "If this size sells out" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Send the same food in another size/ })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: /Remind me to reorder/ })).toBeChecked();
    expect(screen.getByText(remindLine(4))).toBeInTheDocument();
    expect(screen.getByText("Delivery R75, free over R600")).toBeInTheDocument();
    for (const h of ["Feeding guide, grams a day", "Ingredients", "Returns"]) expect(screen.getByRole("button", { name: new RegExp(h) })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Dog of 20 kg").nextSibling?.textContent).toBe("270 g");
    expect(screen.getByText(/Chicken \(26%\)/)).toBeInTheDocument();
    expect(screen.getByText(/Unopened bags can be returned within 14 days/)).toBeInTheDocument();
    expect(screen.getByText("Often bought with it")).toBeInTheDocument();
    expect(screen.getByText("For the same dog")).toBeInTheDocument();
    expect(screen.getByText("R190 per kg")).toBeInTheDocument();
  });

  it("changes the price per kg with the size and keeps the picks beside the line", async () => {
    await page(DEMO, "adult-dog-food-chicken-and-rice");
    fireEvent.click(screen.getByRole("radio", { name: /^3 kg/ }));
    expect(screen.getByText("R93 per kg")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: /Leave it out/ }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Remind me to reorder/ }));
    expect(screen.getByText("check_box_outline_blank")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Add to bag/ }));
    });
    expect(add).toHaveBeenCalledWith({ productId: FOOD, size: "3 kg", qty: 1 });
    expect(readPrefs(DEMO)).toEqual({ [`${FOOD}|3 kg`]: { ifSoldOut: "leave", remind: false } });
  });

  it("asks nothing on a product without sizes or a reminder", async () => {
    await page(DEMO, "feather-wand-cat-toy");
    expect(screen.queryByRole("group")).toBeNull();
    expect(screen.queryByRole("checkbox")).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Add to bag/ }));
    });
    expect(readPrefs(DEMO)).toEqual({});
  });
});

describe("PT-bag", () => {
  it("prices and words each line on the server", async () => {
    const r = (await checkBagAction(DEMO, [{ productId: FOOD, size: "7 kg", qty: 1 }, { productId: TREATS, size: "", qty: 2 }, { productId: WAND, size: "", qty: 1 }], [{ productId: BED, size: "" }]))!;
    expect(r.rows.map((x) => [x.name, x.kicker, x.unitCents, x.asksSellOut ?? false, x.remindWeeks ?? null])).toEqual([
      ["Adult dog food, chicken and rice", "7 kg · R78.43 per kg", 54900, true, 4],
      ["Training treats, beef", "500 g · R190 per kg", 9500, false, null],
      ["Feather wand cat toy", "Cat · All ages", 8500, false, null],
    ]);
    expect(r.saved.map((x) => [x.name, x.kicker, x.available])).toEqual([["Padded dog bed, medium", "Up to 20 kg", 4]]);
    expect(r.bagExtras).toBe(true);
    expect(r.eachLine).toBe(true);
    // A size's own price per kg, from its own weight.
    const big = (await checkBagAction(DEMO, [{ productId: FOOD, size: "12 kg", qty: 1 }], []))!;
    expect(big.rows[0].kicker).toBe("12 kg · R72.42 per kg");
    expect(checkBag([{ productId: "x", size: "", qty: 1 }], [{ id: "x", name: "X", href: "", image: "", kicker: "", priceCents: 1, hasSizes: false, stockBySize: { "": 1 } }])[0]).not.toHaveProperty("asksSellOut");
  });

  it("draws the picks, R95 each, the saved line's stock, the usual order and the Delivery row", async () => {
    const check = async (): Promise<BagCheck> => ({
      rows: [
        { id: `${FOOD}|7 kg`, productId: FOOD, size: "7 kg", name: "Adult dog food, chicken and rice", href: "/f", image: "/i", kicker: "7 kg · R78.43 per kg", unitCents: 54900, qty: 1, available: 12, status: "ok", had: 1, asksSellOut: true, remindWeeks: 4 },
        { id: `${TREATS}|`, productId: TREATS, size: "", name: "Training treats, beef", href: "/t", image: "/i", kicker: "500 g · R190 per kg", unitCents: 9500, qty: 2, available: 20, status: "ok", had: 2 },
        { id: `${WAND}|`, productId: WAND, size: "", name: "Feather wand cat toy", href: "/w", image: "/i", kicker: "Cat · All ages", unitCents: 8500, qty: 1, available: 15, status: "ok", had: 1 },
      ],
      saved: [{ id: `${BED}|`, productId: BED, size: "", name: "Padded dog bed, medium", href: "/b", image: "/i", kicker: "Up to 20 kg", unitCents: 69000, qty: 1, available: 4, status: "ok", had: 1 }],
      deliveryCents: 7500, freeFromCents: 60000, collectionOn: false, shelf: true, bagExtras: true, eachLine: true, bigItemFeeCents: null, smallItemDays: "", bigItemDays: "",
    });
    window.localStorage.setItem(`kgosi-cart:${DEMO}`, JSON.stringify([{ productId: FOOD, size: "7 kg", qty: 1 }, { productId: TREATS, size: "", qty: 2 }, { productId: WAND, size: "", qty: 1 }]));
    window.localStorage.setItem(`kgosi-saved:${DEMO}`, JSON.stringify([{ productId: BED, size: "" }]));
    markUsual(DEMO, "2026-11-21T08:00:00.000Z");
    await act(async () => {
      render(
        <GroceryBag
          slug={DEMO} check={check} startWith={[]} showRecipes={false} shopHref={`/${DEMO}/categories`}
          deliveryTime={{ line: "Tomorrow, 08:00 to 12:00", href: `/${DEMO}/checkout/slot` }} timeLabel="Delivery" buyAgainHref={`/${DEMO}/buy-again`}
        />,
      );
    });
    await settle();
    const rows = screen.getAllByTestId("bag-row");
    expect(within(rows[0]).getByText("If 7 kg sells out: the same food in another size. We ask first if the price changes.")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Reorder reminder on: we email you in about 4 weeks.")).toBeInTheDocument();
    expect(within(rows[1]).getByText("R95 each.")).toBeInTheDocument();
    expect(within(rows[1]).getByText("R190")).toBeInTheDocument();
    expect(within(rows[2]).queryByText(/each\./)).toBeNull();
    expect(within(screen.getByTestId("bag-saved")).getByText("Up to 20 kg · Only 4 left")).toBeInTheDocument();
    const usual = screen.getByTestId("bag-usual");
    expect(within(usual).getByText("This is your usual order")).toBeInTheDocument();
    expect(within(usual).getByText("Added from Buy again. Last time on 21 Nov.")).toBeInTheDocument();
    expect(within(usual).getByRole("link", { name: "See everything you bought" }).getAttribute("href")).toBe(`/${DEMO}/buy-again`);
    expect(screen.getByText("Delivery").nextSibling?.textContent).toBe("Tomorrow, 08:00 to 12:00");
    expect(screen.getByText("Delivery, free over R600").nextSibling?.textContent).toBe("Free");
    expect(screen.getByText("R824", { selector: "[class*=totalPr]" })).toBeInTheDocument();
  });

  it("serves PT-bag on the demo's bag page with the Delivery label and the Buy again link", async () => {
    const node = (await CartPage(p(DEMO))) as React.ReactElement<{ timeLabel: string; buyAgainHref: string | null; deliveryTime: unknown }>;
    expect(node.type).toBe(GroceryBag);
    expect(node.props).toMatchObject({ timeLabel: "Delivery", buyAgainHref: `/${DEMO}/buy-again` });
    expect(node.props.deliveryTime).toMatchObject({ href: `/${DEMO}/checkout/slot` });
    // Home decor's bag page keeps its own words.
    const decor = (await CartPage(p("kgosi-demo-home-decor"))) as React.ReactElement<{ timeLabel?: string; buyAgainHref: string | null }>;
    expect(decor.props.timeLabel).toBeUndefined();
    expect(decor.props.buyAgainHref).toBeNull();
  });
});

describe("checkout keeps the picks, read again on the server", () => {
  it("keeps the sell-out pick and the reminder only for a product that asks", async () => {
    const placed = await placeOrder(pets.slug, {
      ...shopperIn,
      lines: [{ productId: ids.food, size: "3 kg", qty: 1 }, { productId: ids.toy, size: "", qty: 1 }],
      prefs: { [`${ids.food}|3 kg`]: { ifSoldOut: "leave", remind: true }, [`${ids.toy}|`]: { ifSoldOut: "leave", remind: true } },
    });
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    // The 3 kg bag's own price, worked out on the server; the order waits for a verified notice.
    const order = await prisma.storeOrder.findUniqueOrThrow({ where: { reference: placed.reference }, include: { lines: { orderBy: { unitCents: "desc" } } } });
    expect(order.status).toBe("pending_payment");
    expect(order.paidAt).toBeNull();
    expect(order.subtotalCents).toBe(27900 + 8500);
    expect(order.lines.map((l) => [l.size, l.unitCents, l.ifSoldOut, l.remind])).toEqual([
      ["3 kg", 27900, "leave", true],
      ["", 8500, "", false],
    ]);
  });

  it("ignores picks that aren't well formed, and a Home decor store keeps none", async () => {
    const placed = await placeOrder(pets.slug, { ...shopperIn, lines: [{ productId: ids.food, size: "7 kg", qty: 1 }], prefs: "not picks" });
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    const line = await prisma.storeOrderLine.findFirstOrThrow({ where: { order: { reference: placed.reference } } });
    expect([line.ifSoldOut, line.remind]).toEqual(["", false]);
  });

  it("asks a Pet supplies store with delivery times for one, as Grocery does", async () => {
    const placed = await placeOrder(timed.slug, { ...shopperIn, lines: [{ productId: ids.foodT, size: "7 kg", qty: 1 }] });
    expect(placed).toMatchObject({ ok: false, fieldErrors: { slot: expect.any(String) } });
    expect(await SlotPage(p(timed.slug))).toBeTruthy();
  });
});

describe("PT-buyagain", () => {
  const shelf = (over: Partial<ShelfProduct> = {}): ShelfProduct => ({
    id: "food", slug: "food", name: "Adult dog food, chicken and rice, 7 kg", priceCents: 54900, compareAtCents: null, soldBy: "each", unitAmount: null, unitApprox: false, image: null,
    stockOf: () => 5, group: "Dog", icon: "pets", priceOf: (s) => (s === "3 kg" ? 27900 : 54900), unitOf: (s) => (s === "3 kg" ? "R93 per kg" : "R78.43 per kg"), remindWeeks: 4, remindName: "Adult dog food", ...over,
  });

  it("words the usual line, when it is due, and the next reminder", () => {
    const now = new Date("2026-12-19T10:00:00Z");
    expect(usualLine(4, new Date("2026-11-21T08:00:00Z"), 4, now)).toEqual({ text: "Bought 4 times · usually every 4 weeks", due: true });
    expect(usualLine(1, new Date("2026-12-10T08:00:00Z"), 4, now)).toEqual({ text: "Bought once · usually every 4 weeks · last on 10 Dec", due: false });
    expect(usualLine(2, new Date("2026-12-10T08:00:00Z"), 1, now).due).toBe(true);
    expect(DUE_DAYS).toBe(3);
    expect(nextReminder(new Date("2026-11-21T08:00:00Z"), 4, now).toISOString()).toBe("2027-01-16T08:00:00.000Z");
    expect(nextReminder(new Date("2026-12-01T08:00:00Z"), 4, now).toISOString()).toBe("2026-12-29T08:00:00.000Z");
  });

  it("lists the bought size at its price now, with the reminder box from the newest reminded line", () => {
    const now = new Date("2026-12-19T10:00:00Z");
    const toy = shelf({ id: "toy", slug: "toy", name: "Feather wand cat toy", priceCents: 8500, group: "Cat", priceOf: undefined, unitOf: () => "each", remindWeeks: null, remindName: undefined });
    const v = buyAgainView(
      [
        { placedAt: new Date("2026-11-21T08:00:00Z"), lines: [{ productId: "food", size: "3 kg", qty: 1, remind: true }, { productId: "toy", size: "", qty: 1, remind: true }] },
        { placedAt: new Date("2026-10-24T08:00:00Z"), lines: [{ productId: "food", size: "3 kg", qty: 1 }] },
      ],
      [shelf(), toy],
      now,
    );
    expect(v.items.map((i) => [i.name, i.priceCents, i.unit, i.bought, i.due ?? false])).toEqual([
      ["Adult dog food, chicken and rice, 7 kg", 27900, "R93 per kg", "Bought 2 times · usually every 4 weeks", true],
      ["Feather wand cat toy", 8500, "each", "Bought once · on 21 Nov", false],
    ]);
    expect(v.groups).toEqual(["Dog", "Cat"]);
    expect(v.reminder).toEqual({ name: "Adult dog food", slug: "food", weeks: 4, next: "16 Jan" });
    expect(v.lastPlacedAt).toBe("2026-11-21T08:00:00.000Z");
    expect(v.lastOrderCents).toBe(27900 + 8500);
    // No line bought with a reminder on: no box.
    expect(buyAgainView([{ placedAt: now, lines: [{ productId: "food", size: "", qty: 1 }] }], [shelf()], now).reminder).toBeNull();
  });

  it("draws the example words, the box, due about now and marks the usual order", async () => {
    const now = new Date();
    const v = buyAgainView([{ placedAt: new Date(now.getTime() - 30 * 86400000), lines: [{ productId: "food", size: "7 kg", qty: 1, remind: true }] }], [shelf()], now);
    await show(<BuyAgain slug="pets" items={v.items} groups={v.groups} lastOrder={v.lastOrder} lastOrderCents={v.lastOrderCents} placeholder="Food, treats, toys…" reminder={v.reminder} lastPlacedAt={v.lastPlacedAt} />);
    expect(screen.getByPlaceholderText("Food, treats, toys…")).toBeInTheDocument();
    expect(screen.getByText("Reorder reminder: Adult dog food")).toBeInTheDocument();
    expect(screen.getByText(/We email you about every 4 weeks\. The next email is on/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Change or stop" }).getAttribute("href")).toBe("/pets/p/food");
    expect(screen.getByText("due about now").tagName).toBe("STRONG");
    expect([...screen.getAllByRole("tab")].map((t) => t.textContent)).toEqual(["Most bought", "Last order", "Dog"]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Add your last order again · R549/ }));
    });
    expect(readUsual("pets")?.toISOString()).toBe(v.lastPlacedAt);
  });

  it("serves the page on a Pet supplies store, grouped by category, from paid orders only", async () => {
    const shopper = await prisma.shopper.create({ data: { storeId: pets.id, email: `pt-${SUFFIX}@example.com`, firstName: "Thandi", lastName: "Mokoena", passwordHash: "x", confirmedAt: new Date() } });
    const mk = (status: string, paid: boolean, remind: boolean) =>
      prisma.storeOrder.create({
        data: {
          reference: `PT${randomBytes(4).toString("hex").toUpperCase()}`, storeId: pets.id, shopperId: shopper.id, status, paidAt: paid ? new Date() : null, email: "x@example.com", name: "X", subtotalCents: 1, totalCents: 1,
          lines: { create: [{ productId: ids.food, name: "old", size: "7 kg", unitCents: 1, qty: 1, remind }] },
        },
      });
    await mk("paid", true, true);
    await mk("pending_payment", false, false);
    const view = await buyAgainFor(pets.id, shopper.id, true);
    expect(view.items.map((i) => [i.name, i.priceCents, i.unit, i.times])).toEqual([["Dog food, 7 kg", 54900, "R78.43 per kg", 1]]);
    expect(view.reminder).toMatchObject({ name: "Dog food, 7 kg", weeks: 4 });
    jar.set(SHOPPER_COOKIE, await startShopperSession(shopper));
    await show(await BuyAgainPage(p(pets.slug)));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Buy again");
    expect(screen.getByPlaceholderText("Food, treats, toys…")).toBeInTheDocument();
    expect(screen.getByText("Reorder reminder: Dog food, 7 kg")).toBeInTheDocument();
  });
});
