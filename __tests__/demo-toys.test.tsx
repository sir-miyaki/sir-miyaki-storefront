// Step 16, the Kids' toys demo: the "Kgosi demo: Kids' toys" store from its
// migration, and TY-home, TY-categories, TY-shop, TY-product, TY-bag and
// TY-gift (the gift finder) on the Grocery template, with the gift choice the
// Handmade gifts store shares (lib/shop/gift.ts): the wrap on one toy, its
// card and Hide prices, priced on the server into checkout's total. The demo
// rows are read, never changed; the test's own store carries a random suffix
// and is removed in afterAll.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type React from "react";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { randomBytes } from "node:crypto";

const req = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => req.headers, cookies: async () => ({ get: () => undefined }) }));
const nav = vi.hoisted(() => ({ path: "/", push: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: nav.push, refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => nav.path,
}));

import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import StoreLayout from "@/app/[store]/layout";
import StoreHomePage from "@/app/[store]/(home)/page";
import StoreCategoriesPage from "@/app/[store]/categories/page";
import StoreCategoryPage from "@/app/[store]/categories/[category]/page";
import ProductPage from "@/app/[store]/p/[product]/page";
import CartPage from "@/app/[store]/cart/page";
import GiftPage, { generateMetadata as giftMetadata } from "@/app/[store]/gift/page";
import { CartContext } from "@/app/cart/CartProvider";
import { checkBagAction, type BagCheck } from "@/app/[store]/cart/bag-action";
import { GroceryBag } from "@/components/storefront/GroceryBag";
import { GiftFinder, seeAllHref } from "@/components/storefront/gift/GiftFinder";
import { ageChips } from "@/components/storefront/ShelfHome";
import { placeOrder } from "@/lib/shop/checkout";
import { loadOrder } from "@/lib/shop/order";
import { bagTotals, type BagRow } from "@/lib/shop/bag";
import { CATEGORY_SHELF_KINDS, isCategoryShelfKind, sortAndFilter, shelfFilters } from "@/lib/shop/grocery";
import { SHELF_LOOKS, shelfLook } from "@/lib/shop/shelf-looks";
import { ALL_AGES, BUDGETS, FINDER_AGES, SHOP_AGES, bandById, finderHead, findGifts, suitsAge } from "@/lib/shop/ages";
import { GIFT_ROW, NO_GIFT, addAsGift, addAsGiftLine, readGift, writeGift } from "@/lib/shop/gift";
import { isGroupIcon } from "@/lib/dashboard/aisle-words";
import { ICON_NAMES } from "@/app/fonts";
import { DEMOS_NOT_ON_HOME } from "@/components/marketing/DemoStores";
import { fakeKey } from "./support/fake-keys";

const DEMO = "kgosi-demo-kids-toys";
const TRAIN = "demo_toys_number-train";
const DINOS = "demo_toys_dinosaurs";
const BLOCKS = "demo_toys_soft-blocks";
const FOREST = "demo_toys_forest";
const FIRST = `/${DEMO}/categories/demo_toys_wooden-toys`;
const SUFFIX = randomBytes(4).toString("hex");
const storeIds: string[] = [];
const OWN = { id: "1" + "0".repeat(6) + "7", key: `merchant${SUFFIX}`, pass: fakeKey("sk", "test", `ty${SUFFIX}`) };
const shopper = { name: "Palesa K", email: "palesa@example.com", phone: "0820000000", address: "2 Test Street, Centurion" };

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
const settle = () => act(async () => new Promise((r) => setTimeout(r, 120)));
const cardsIn = (root: HTMLElement) => within(root).getAllByRole("link").filter((a) => a.getAttribute("href")?.includes("/p/"));

let toys: { id: string; slug: string };
let wrapId: string;
let ids: { train: string; blocks: string };

beforeAll(async () => {
  document.cookie = "kgosi-count-visits=0; Path=/";
  process.env.PAYFAST_MODE = "sandbox";
  const s = await prisma.store.create({
    data: {
      slug: `ty-own-${SUFFIX}`, name: `Toys ${SUFFIX}`, kind: "Kids' toys", deliveryCents: 7500, freeDeliveryFromCents: 80000, giftMessageMax: 150,
      payfastMerchantId: OWN.id, payfastMerchantKey: OWN.key, payfastPassphrase: encryptSecret(OWN.pass),
      subscription: { create: { plan: "starter", status: "active", amountCents: 57500, complimentary: true } },
      giftWraps: { create: [{ name: "Gift wrap and a card", priceCents: 3000 }] },
    },
    include: { giftWraps: true },
  });
  toys = s;
  storeIds.push(s.id);
  wrapId = s.giftWraps[0].id;
  const train = await prisma.storeProduct.create({ data: { storeId: s.id, slug: "train", name: "Number train", priceCents: 42000, stock: 5, sizes: { create: [{ label: "0 to 5", stock: 3, priceCents: 42000 }, { label: "0 to 9", stock: 2, priceCents: 56000 }] } } });
  const blocks = await prisma.storeProduct.create({ data: { storeId: s.id, slug: "blocks", name: "Blocks", priceCents: 35000, stock: 5 } });
  ids = { train: train.id, blocks: blocks.id };
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

afterAll(async () => {
  await prisma.storeOrder.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
});

describe("the Kids' toys kind on the Categories template", () => {
  it("runs on the Grocery template with its own look", () => {
    expect(CATEGORY_SHELF_KINDS).toEqual(["Home decor", "Handmade gifts", "Kids' toys", "Pet supplies", "Phone accessories"]);
    expect(Object.keys(SHELF_LOOKS)).toEqual([...CATEGORY_SHELF_KINDS]);
    expect(isCategoryShelfKind("Kids' toys")).toBe(true);
    const look = shelfLook("Kids' toys")!;
    expect(look).toMatchObject({ heroPrimary: "Shop by age", collectionTitle: "Loved this month", sortLabel: "Most popular", sort: "popular", filterLabel: "No small parts, price", note: "Every toy shows its age" });
    expect(look.special).toEqual({ menu: "Gift finder", footer: "Gift finder", path: "gift" });
    expect(look.gift).toMatchObject({ page: "finder", chips: "age", ageChips: true, pdpGift: "tick", bagTick: "hide", messageLabel: "Message for the card" });
    expect(shelfFilters(look.filterLabel, look.gift!.filters).map((f) => f.label)).toEqual(["No small parts, price", "No small parts", "On sale", "In stock", "On sale, in stock"]);
  });

  it("draws every category icon and keeps the store off the Kgosi home until step 17", () => {
    for (const icon of ["toys", "pets", "widgets", "train", "extension", "theater_comedy", "child_care", "redeem", "cake", "verified_user", "warning"]) {
      expect(ICON_NAMES as readonly string[]).toContain(icon);
    }
    for (const icon of ["toys", "pets", "widgets", "train", "extension", "theater_comedy", "child_care"]) expect(isGroupIcon(icon)).toBe(true);
    expect(DEMOS_NOT_ON_HOME).toContain(DEMO);
  });
});

describe("ages and budgets (lib/shop/ages)", () => {
  it("suits a toy to an age by the youngest age it is for", () => {
    const three = bandById(SHOP_AGES, "3-5")!;
    expect(suitsAge(3, three)).toBe(true);
    expect(suitsAge(1, three)).toBe(true);
    expect(suitsAge(4, three)).toBe(true);
    expect(suitsAge(5, three)).toBe(false);
    expect(suitsAge(null, bandById(SHOP_AGES, "0-1")!)).toBe(true);
    expect(suitsAge(0, bandById(SHOP_AGES, "0-1")!)).toBe(true);
    expect(suitsAge(1, bandById(SHOP_AGES, "0-1")!)).toBe(false);
    expect(suitsAge(12, bandById(SHOP_AGES, "5-up")!)).toBe(true);
    expect(bandById(SHOP_AGES, "nope")).toBeNull();
    expect(SHOP_AGES.map((a) => a.label)).toEqual(["0 to 1", "1 to 3", "3 to 5", "5 and up"]);
    expect(FINDER_AGES.map((a) => a.label)).toEqual(["0 to 1", "1 to 3", "3 to 5", "5 to 8"]);
    expect(BUDGETS.map((b) => b.label)).toEqual(["Under R300", "R300 to R600", "Over R600"]);
  });

  it("finds gifts for the age, budget and likes, the closest fit first", () => {
    const items = [
      { id: "a", price: 35000, ageMin: 1, likes: ["Counting"] },
      { id: "b", price: 42000, ageMin: 3, likes: ["Counting"] },
      { id: "c", price: 28500, ageMin: 3, likes: ["Animals"] },
      { id: "d", price: 56000, ageMin: 3, likes: ["Animals"], soldOut: true },
      { id: "e", price: 59500, ageMin: 3, likes: ["Building"] },
    ];
    const age = bandById(FINDER_AGES, "3-5");
    const budget = BUDGETS[1];
    expect(findGifts(items, age, budget, ["Animals", "Counting"]).map((i) => i.id)).toEqual(["b", "a"]);
    expect(findGifts(items, null, null, []).map((i) => i.id)).toEqual(["a", "b", "c", "e"]);
    expect(finderHead(3, age, budget)).toBe("3 gifts for age 3 to 5, R300 to R600");
    expect(finderHead(1, null, null)).toBe("1 gift");
    expect(addAsGift("train", 45000)).toBe("Add the train as a gift · R450");
    expect(addAsGiftLine("train", 42000, 3000)).toBe("R420 for the train and R30 for gift wrap and the card.");
    expect(seeAllHref("/s/categories/w", 3)).toBe("/s/categories/w?age=3-5");
    expect(seeAllHref("/s/categories/w", 5)).toBe("/s/categories/w?age=5-up");
    expect(seeAllHref("/s/categories/w", null)).toBe("/s/categories/w");
    expect(ageChips("s", [{ id: "w", name: "W", icon: "toys", showInBar: true, subs: [] }]).map((c) => [c.label, c.href])).toEqual([
      [ALL_AGES, "/s/categories/w"], ["0 to 1", "/s/categories/w?age=0-1"], ["1 to 3", "/s/categories/w?age=1-3"], ["3 to 5", "/s/categories/w?age=3-5"], ["5 and up", "/s/categories/w?age=5-up"],
    ]);
  });
});

describe("the demo store from its migration", () => {
  it("is named as drawn, in the drawn colours, with its one wrap, delivery and town, and no photos", async () => {
    const s = await prisma.store.findUniqueOrThrow({ where: { slug: DEMO }, include: { giftWraps: true } });
    expect(s).toMatchObject({
      name: "Kgosi demo: Kids' toys", kind: "Kids' toys", isDemo: true, colorPrimary: "#3E6B48", colorBackground: "#F5F1E8",
      deliveryCents: 7500, freeDeliveryFromCents: 80000, deliveryMaxDays: 2, town: "Centurion", giftMessageMax: 150, giftNote: "We write it by hand.", splitShipCents: null,
    });
    expect(s.giftWraps.map((w) => [w.name, w.priceCents])).toEqual([["Gift wrap and a card", 3000]]);
    const products = await prisma.storeProduct.findMany({ where: { storeId: s.id } });
    expect(products.every((x) => (x.imageUrl === null || x.imageUrl.startsWith("/demo/kids-toys/")) && x.galleryUrls.length === 0)).toBe(true);
    expect(products.every((x) => x.id.length <= 40)).toBe(true);
  });
});

describe("TY-home", () => {
  it("draws the hero with the birthday card, the categories, How old are they? before Loved this month, and the list band", async () => {
    const { container } = await inStore(DEMO, StoreHomePage(p(DEMO)));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Wooden toys for every age.");
    expect(screen.getByText("This is a demo store to show what a kids' toy shop looks like on Kgosi.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Shop by age/ })).toHaveAttribute("href", FIRST);
    expect(screen.getAllByRole("link", { name: "Gift finder" })[0]).toHaveAttribute("href", `/${DEMO}/gift`);
    expect(screen.getByText("Shopping for a birthday?")).toBeInTheDocument();
    expect(screen.getByText("Find a gift by age")).toBeInTheDocument();
    expect(screen.getByText("Choose their age and budget, and we show toys that suit them, with gift wrap and a card.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open the gift finder" })).toHaveAttribute("href", `/${DEMO}/gift`);
    const counts = [...container.querySelectorAll(`a[href^="/${DEMO}/categories/"]`)].map((t) => t.textContent).filter((t) => t?.includes("in the demo"));
    expect(counts.slice(0, 8)).toEqual([
      "toysWooden toys6 items in the demo",
      "petsAnimals & figures3 items in the demo",
      "widgetsBuilding blocks1 item in the demo",
      "trainTrains & vehicles1 item in the demo",
      "extensionPuzzlesEmpty in the demo",
      "theater_comedyPretend playEmpty in the demo",
      "child_careBaby toys1 item in the demo",
      "redeemGift boxes1 item in the demo",
    ]);
    const band = screen.getByRole("heading", { name: "How old are they?" }).closest("section")!;
    expect(within(band).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["BabiesUp to 1 year", `${FIRST}?age=0-1`],
      ["Toddlers1 to 3 years", `${FIRST}?age=1-3`],
      ["Little makers3 years and up", `${FIRST}?age=3-5`],
    ]);
    // Each tile shows its drawn toy's photo, lazy.
    expect([...band.querySelectorAll("img")].map((i) => [i.getAttribute("src"), i.getAttribute("loading")])).toEqual(
      ["soft-colour-blocks-24-pieces", "safari-animals-and-blocks", "wooden-number-train"].map((f) => [`/demo/kids-toys/${f}.webp`, "lazy"]),
    );
    const loved = screen.getByRole("heading", { name: "Loved this month" }).closest("section")!;
    expect(band.compareDocumentPosition(loved) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(loved).getByText("Index · 6 items")).toBeInTheDocument();
    expect(within(loved).getAllByRole("link").filter((a) => !a.getAttribute("href")?.includes("/p/")).map((a) => a.textContent)).toEqual([ALL_AGES, "0 to 1", "1 to 3", "3 to 5", "5 and up"]);
    expect(cardsIn(loved).map((c) => c.textContent)).toEqual([
      "Age 3+Wooden number trainR420Age 3+ · 6 pieces · Pine",
      "Age 3+Wooden dinosaurs, set of 3R285Age 3+ · Hand painted",
      "Age 1+Soft colour blocks, 24 piecesR350Age 1+ · Large pieces",
      "Age 3+Only 2 leftWooden forest and animalsR560Age 3+ · 12 pieces",
      "Age 2+Safari animals and blocksR690Age 2+ · 30 pieces",
      "Gift boxGift box: blocks and dinosaursR635R595Age 3+ · Gift wrapped",
    ]);
    expect(screen.getByText("Hear about new toys first")).toBeInTheDocument();
    expect(screen.getByText("One email when new toys arrive, and nothing else.")).toBeInTheDocument();
    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(["Categories", "Wooden toys", "Gift finder"]);
    expect(screen.getByText(/© \d{4} Kgosi demo: Kids' toys · Centurion/)).toBeInTheDocument();
  });
});

describe("TY-categories and TY-shop", () => {
  it("lists every category with its drawn count", async () => {
    await inStore(DEMO, StoreCategoriesPage(p(DEMO)));
    expect(screen.getByRole("link", { name: /^Wooden toys6 items ?in the demo$/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^PuzzlesEmpty ?in the demo$/ })).toBeInTheDocument();
  });

  const shop = (age?: string) =>
    inStore(DEMO, StoreCategoryPage({ params: Promise.resolve({ store: DEMO, category: "demo_toys_wooden-toys" }), searchParams: Promise.resolve(age ? { age } : {}) }));

  it("draws Wooden toys with its chips, the Age chips, the safety box and the toolbar", async () => {
    await shop();
    expect(screen.getByText("Category · 6 items")).toBeInTheDocument();
    expect(screen.getAllByRole("link").filter((a) => /\(\d\)$/.test(a.textContent ?? "")).map((a) => a.textContent)).toEqual(["All (6)", "Animals (3)", "Blocks (1)", "Trains (1)", "Gift boxes (1)"]);
    expect(screen.getByText("Age")).toBeInTheDocument();
    const ages = screen.getAllByRole("link").filter((a) => [ALL_AGES, "0 to 1", "1 to 3", "3 to 5", "5 and up"].includes(a.textContent ?? ""));
    expect(ages.map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("aria-current")])).toEqual([
      [ALL_AGES, FIRST, "page"], ["0 to 1", `${FIRST}?age=0-1`, null], ["1 to 3", `${FIRST}?age=1-3`, null], ["3 to 5", `${FIRST}?age=3-5`, null], ["5 and up", `${FIRST}?age=5-up`, null],
    ]);
    expect(screen.getByText("Every toy shows its age and safety notes")).toBeInTheDocument();
    expect(screen.getByText("Toys with small parts are marked, so you can leave them out for children under 3 with the No small parts filter.")).toBeInTheDocument();
    expect(screen.getByLabelText("Sort")).toHaveValue("popular");
    expect(screen.getByText("Every toy shows its age")).toBeInTheDocument();
    expect(cardsIn(document.body)).toHaveLength(6);
    fireEvent.change(screen.getByLabelText("Filter"), { target: { value: "nosmall" } });
    expect(cardsIn(document.body).map((c) => c.textContent)).toEqual([
      "Age 1+Soft colour blocks, 24 piecesR350Age 1+ · Large pieces",
      "Age 2+Safari animals and blocksR690Age 2+ · 30 pieces",
    ]);
  });

  it("shows the toys for the age picked, and keeps the sub-category in the chips' links", async () => {
    await shop("1-3");
    expect(screen.getByRole("link", { name: "1 to 3" })).toHaveAttribute("aria-current", "page");
    expect(cardsIn(document.body).map((c) => c.textContent?.includes("Soft colour blocks") || c.textContent?.includes("Safari"))).toEqual([true, true]);
    expect(screen.getByText("Category · 2 items")).toBeInTheDocument();
    cleanup();
    await inStore(DEMO, StoreCategoryPage({ params: Promise.resolve({ store: DEMO, category: "demo_toys_wooden-toys" }), searchParams: Promise.resolve({ sub: "demo_toys_sub_animals", age: "nope" }) }));
    expect(screen.getByRole("link", { name: "3 to 5" })).toHaveAttribute("href", `${FIRST}?sub=demo_toys_sub_animals&age=3-5`);
    expect(screen.getByRole("link", { name: ALL_AGES })).toHaveAttribute("href", `${FIRST}?sub=demo_toys_sub_animals`);
    expect(cardsIn(document.body)).toHaveLength(3);
  });

  it("filters out small parts", () => {
    expect(sortAndFilter([{ price: 1, soldOut: false, createdAt: "", smallParts: true }] as never[], "popular", "nosmall")).toEqual([]);
  });
});

describe("TY-product", () => {
  const add = vi.fn(async () => {});
  async function open(slug: string) {
    const node = (await ProductPage({ params: Promise.resolve({ store: DEMO, product: slug }) })) as ReactNode;
    await act(async () => {
      render(<CartContext.Provider value={{ add, openDrawer: vi.fn() } as never}>{node}</CartContext.Provider>);
    });
  }

  it("draws the train as TY-product: age kicker, labels, the warning, priced numbers, the wrap tick, delivery and its rows", async () => {
    await open("wooden-number-train");
    expect(screen.getByText("Categories").closest("span")).toHaveTextContent("Categories / Wooden toys / Wooden number train");
    expect(screen.getAllByText("Age 3+").length).toBeGreaterThan(1);
    expect(screen.getByText("6 pieces")).toBeInTheDocument();
    expect(screen.getByText("Pine and beech")).toBeInTheDocument();
    expect(screen.getByText("Small parts. Not for children under 3.")).toBeInTheDocument();
    expect(screen.getByText("The number pegs could be swallowed. Play together and put the pegs away after use.")).toBeInTheDocument();
    expect(screen.getByText("Numbers")).toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual(["0 to 5R420", "0 to 9R560"]);
    const tick = screen.getByRole("checkbox", { name: /Gift wrap and a card, R30/ });
    expect(tick).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("Kraft paper, ribbon and your message, written by hand. You write the message before checkout.")).toBeInTheDocument();
    expect(screen.getByText("Delivery R75, free over R800")).toBeInTheDocument();
    expect(screen.getByText("Arrives in 2 working days in Gauteng. The bag shows the day.")).toBeInTheDocument();
    expect(screen.queryByText("Sending it as a gift?")).toBeNull();
    expect(screen.getAllByRole("button", { expanded: true }).map((b) => b.textContent)).toEqual(["Safety and ageremove", "Sizeremove", "Returnsremove"]);
    for (const [k, v] of [["Age", "3 years and up"], ["Small parts", "Yes, the number pegs"], ["Paint", "Water-based"], ["Magnets", "Sealed inside the wood"], ["Train length", "48 cm"], ["Carriage height", "9 cm"], ["Weight", "650 g"]]) {
      expect(screen.getByRole("rowheader", { name: k }).nextSibling?.textContent).toBe(v);
    }
    expect(screen.getByText("Return it unopened within 30 days. Faulty toys are replaced for free.")).toBeInTheDocument();
    expect(screen.getByText("Also for age 3+")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Plays well with it" })).toBeInTheDocument();
    // The tick wraps this toy, with Hide prices on as recommended.
    fireEvent.click(tick);
    fireEvent.click(screen.getByRole("button", { name: /Add to bag/ }));
    await settle();
    expect(add).toHaveBeenLastCalledWith({ productId: TRAIN, size: "0 to 5", qty: 1 });
    expect(readGift(DEMO)).toMatchObject({ wrapId: "demo_toys_wrap", forProductId: TRAIN, hidePrices: true });
  });

  it("adds without a gift when the tick is off", async () => {
    await open("soft-colour-blocks-24-pieces");
    expect(screen.queryByText(/Small parts\./)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Add to bag/ }));
    await settle();
    expect(readGift(DEMO)).toEqual(NO_GIFT);
  });
});

describe("TY-bag", () => {
  it("prices the demo bag on the server with the toys' lines", async () => {
    const r = (await checkBagAction(DEMO, [{ productId: TRAIN, size: "0 to 5", qty: 1 }, { productId: DINOS, size: "", qty: 1 }, { productId: BLOCKS, size: "", qty: 1 }], [{ productId: FOREST, size: "" }]))!;
    expect(r.rows.map((x) => [x.kicker, x.note, x.unitCents])).toEqual([
      ["Numbers 0 to 5 · Age 3+", "Small parts. Not for children under 3.", 42000],
      ["Age 3+", "Small parts. Not for children under 3.", 28500],
      ["Age 1+", "No small parts.", 35000],
    ]);
    expect(r.saved.map((x) => x.kicker)).toEqual(["Age 3+ · Only 2 left"]);
    expect(r.gift).toMatchObject({ splitShipCents: null, deliveryMaxDays: 2 });
    expect(bagTotals(r.rows, r.deliveryCents, r.freeFromCents, null, { giftCents: 3000 })).toEqual({ subtotal: 105500, delivery: 0, bigItem: 0, gift: 3000, ahead: 0, total: 108500, free: true });
  });

  const row = (x: Partial<BagRow>): BagRow => ({ id: "", productId: "", size: "", name: "", href: "/p", image: "/i", kicker: "", unitCents: 0, qty: 1, available: 9, status: "ok", had: 1, ...x });
  const check = async (): Promise<BagCheck> => ({
    rows: [
      row({ id: `${TRAIN}|0 to 5`, productId: TRAIN, size: "0 to 5", name: "Wooden number train", kicker: "Numbers 0 to 5 · Age 3+", unitCents: 42000, note: "Small parts. Not for children under 3.", shortName: "train" }),
      row({ id: `${DINOS}|`, productId: DINOS, name: "Wooden dinosaurs, set of 3", kicker: "Age 3+", unitCents: 28500, note: "Small parts. Not for children under 3." }),
      row({ id: `${BLOCKS}|`, productId: BLOCKS, name: "Soft colour blocks, 24 pieces", kicker: "Age 1+", unitCents: 35000, note: "No small parts." }),
    ],
    saved: [row({ id: `${FOREST}|`, productId: FOREST, name: "Wooden forest and animals", kicker: "Age 3+ · Only 2 left", unitCents: 56000 })],
    deliveryCents: 7500, freeFromCents: 80000, collectionOn: false, shelf: true, bigItemFeeCents: null, smallItemDays: "", bigItemDays: "",
    gift: { wraps: [{ id: "demo_toys_wrap", name: "Gift wrap and a card", line: "", priceCents: 3000 }], giftLine: "", splitShipCents: null, deliveryTime: "2 working days", deliveryMaxDays: 2, arrival: "Tuesday 22 Dec" },
  });

  it("draws TY-bag: the wrapped train, the lines, Arrives with Change, Hide prices and the totals", async () => {
    window.localStorage.setItem(`kgosi-cart:${DEMO}`, JSON.stringify([{ productId: TRAIN, size: "0 to 5", qty: 1 }, { productId: DINOS, size: "", qty: 1 }, { productId: BLOCKS, size: "", qty: 1 }]));
    writeGift(DEMO, { ...NO_GIFT, wrapId: "demo_toys_wrap", forProductId: TRAIN, hidePrices: true });
    const node = (await CartPage(p(DEMO))) as React.ReactElement<{ giftLook: { bagTick: "wrap" | "hide"; arrivalLink: { label: string; href: string }; giftHref: string } }>;
    expect(node.props.giftLook).toEqual({ bagTick: "hide", arrivalLink: { label: "Change", href: `/${DEMO}/checkout` }, giftHref: `/${DEMO}/gift` });
    await act(async () => {
      render(<GroceryBag slug={DEMO} check={check} startWith={[]} showRecipes={false} giftLook={node.props.giftLook} />);
    });
    await settle();
    expect(screen.getByText("Bag · 3 items")).toBeInTheDocument();
    const rows = screen.getAllByTestId("bag-row");
    expect(within(rows[0]).getByText("Numbers 0 to 5 · Age 3+")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Small parts. Not for children under 3.")).toBeInTheDocument();
    expect(within(rows[0]).getByText(/Gift wrap and a card added\./)).toBeInTheDocument();
    expect(within(rows[0]).getByRole("link", { name: "Edit the message" })).toHaveAttribute("href", `/${DEMO}/gift`);
    expect(within(rows[1]).queryByText(/Gift wrap and a card added/)).toBeNull();
    expect(within(rows[2]).getByText("No small parts.")).toBeInTheDocument();
    expect(screen.getByText("Saved for later · 1")).toBeInTheDocument();
    expect(screen.getByText("Arrives")).toBeInTheDocument();
    expect(screen.getByText("Tuesday 22 Dec")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Change" })).toHaveAttribute("href", `/${DEMO}/checkout`);
    expect(screen.queryByRole("checkbox", { name: /Gift wrap and a card/ })).toBeNull();
    const hide = screen.getByRole("checkbox", { name: /Hide prices on the packing slip/ });
    expect(hide).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("R1,055")).toBeInTheDocument();
    expect(screen.getByText(GIFT_ROW).nextSibling?.textContent).toBe("R30");
    expect(screen.getByText("Delivery, free over R800").nextSibling?.textContent).toBe("Free");
    expect(screen.getByText("R1,085")).toBeInTheDocument();
    await act(async () => fireEvent.click(hide));
    expect(readGift(DEMO).hidePrices).toBe(false);
  });
});

describe("TY-gift, the gift finder", () => {
  it("is the demo's gift page", async () => {
    expect(await giftMetadata(p(DEMO))).toEqual({ title: "Gift finder" });
    const node = (await GiftPage(p(DEMO))) as React.ReactElement<{ messageMax: number; wrap: unknown; allHref: string; items: { id: string; pick: string; shortName: string }[] }>;
    expect(node.type).toBe(GiftFinder);
    expect(node.props).toMatchObject({ messageMax: 150, wrap: { id: "demo_toys_wrap", priceCents: 3000 }, allHref: FIRST });
    expect(node.props.items.find((i) => i.id === TRAIN)).toMatchObject({ pick: "0 to 5", shortName: "train" });
  });

  it("finds the drawn three toys, shows the card and adds the train as a gift", async () => {
    await inStore(DEMO, GiftPage(p(DEMO)));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Find a gift by age");
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "How old are they?" })).getByRole("radio", { name: "3 to 5" }));
    fireEvent.click(within(screen.getByRole("radiogroup", { name: "Your budget" })).getByRole("radio", { name: "R300 to R600" }));
    fireEvent.click(screen.getByRole("button", { name: "Animals" }));
    fireEvent.click(screen.getByRole("button", { name: "Counting" }));
    expect(screen.getByRole("button", { name: "Animals" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("3 gifts for age 3 to 5, R300 to R600")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See all for this age" })).toHaveAttribute("href", `${FIRST}?age=3-5`);
    const names = cardsIn(document.body).map((c) => c.textContent);
    expect(names).toEqual([
      "Age 3+Wooden number trainR420Age 3+ · 6 pieces · Pine",
      "Age 3+Only 2 leftWooden forest and animalsR560Age 3+ · 12 pieces",
      "Age 1+Soft colour blocks, 24 piecesR350Age 1+ · Large pieces",
    ]);
    expect(screen.getByText("Message for the card (up to 150 letters)")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Happy 4th birthday, Neo! Count your way to five. Love, Aunt Palesa" } });
    expect(screen.getByText("66 of 150 letters used. We write it by hand.")).toBeInTheDocument();
    expect(screen.getByText("The card on the gift")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Hide prices on the packing slip/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("R420 for the train and R30 for gift wrap and the card.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Add the train as a gift · R450/ }));
    expect(nav.push).toHaveBeenLastCalledWith(`/${DEMO}/cart`);
    expect(JSON.parse(window.localStorage.getItem(`kgosi-cart:${DEMO}`)!)).toEqual([{ productId: TRAIN, size: "0 to 5", qty: 1 }]);
    expect(readGift(DEMO)).toMatchObject({ wrapId: "demo_toys_wrap", forProductId: TRAIN, hidePrices: true, message: "Happy 4th birthday, Neo! Count your way to five. Love, Aunt Palesa" });
  });

  it("says Nothing matches and offers no button when no toy fits", async () => {
    await show(<GiftFinder slug={DEMO} items={[]} wrap={null} messageMax={150} messageWords="Message for the card" note="" allHref={FIRST} />);
    expect(screen.getByText("Nothing matches")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /as a gift/ })).toBeNull();
  });
});

describe("checkout charges the toy's wrap on the server", () => {
  it("adds the R30 wrap once, names the toy it is for, and counts free delivery on the toys alone", async () => {
    const placed = await placeOrder(toys.slug, {
      ...shopper,
      lines: [{ productId: ids.train, size: "0 to 5", qty: 1 }, { productId: ids.blocks, size: "", qty: 1 }],
      gift: { wrapId, forProductId: ids.train, message: "Happy 4th birthday, Neo!", hidePrices: true },
    });
    expect(placed).toMatchObject({ ok: true, totalCents: 77000 + 7500 + 3000 });
    if (!placed.ok) return;
    const order = (await loadOrder(toys.id, placed.reference))!;
    // R420 + R350 = R770 is under R800: delivery is charged; the wrap doesn't count towards it.
    expect(order).toMatchObject({ subtotalCents: 77000, deliveryCents: 7500, giftWrapCents: 3000, splitShipCents: 0 });
    const full = await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } });
    expect(full).toMatchObject({ giftWrapName: "Gift wrap and a card", giftFor: "Number train", giftMessage: "Happy 4th birthday, Neo!", giftHidePrices: true });
  });

  it("refuses a message past the toy store's 150 letters", async () => {
    expect(await placeOrder(toys.slug, { ...shopper, lines: [{ productId: ids.blocks, size: "", qty: 1 }], gift: { wrapId, message: "x".repeat(151) } })).toMatchObject({ ok: false, error: "Make this shorter." });
  });
});
