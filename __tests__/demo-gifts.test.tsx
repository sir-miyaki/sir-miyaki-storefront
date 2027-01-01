// Step 16, the Handmade gifts demo: the "Kgosi demo: Handmade gifts" store
// from its migration, and GF-home, GF-categories, GF-shop, GF-product,
// GF-bag and GF-gift on the Grocery template. The gift choice (wrap, card,
// Hide prices, another address, Send it ahead) is priced on the server and
// flows into the bag, checkout's total and the PayFast amount; an order is
// paid only after a verified notice. The message is capped, cleaned and
// drawn as text only. Home decor, Grocery and the older demos stay as they
// were. The demo rows are read, never changed; the test's own stores carry a
// random suffix and are removed in afterAll.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type React from "react";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { createHash, randomBytes } from "node:crypto";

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
import { GiftWrapPage } from "@/components/storefront/gift/GiftWrapPage";
import { NAME_HELP } from "@/components/storefront/GroceryPdp";
import { OrderLines } from "@/components/storefront/OrderLines";
import { cardLineChips } from "@/components/storefront/ShelfHome";
import { placeOrder } from "@/lib/shop/checkout";
import { loadOrder, orderPayForm } from "@/lib/shop/order";
import { handleItn } from "@/lib/shop/itn";
import { paramString, pfEncode, type Fetcher } from "@/lib/payfast";
import { aheadPair, bagTotals, checkBag, type BagProduct, type BagRow } from "@/lib/shop/bag";
import { sanitizeCart } from "@/lib/shop/cart";
import { CATEGORY_SHELF_KINDS, groceryItem, isCategoryShelfKind, shelfFilters, sortAndFilter, type GroceryAisle, type GroceryProduct } from "@/lib/shop/grocery";
import { SHELF_LOOKS, shelfLook, shelfToHref } from "@/lib/shop/shelf-looks";
import {
  AHEAD_ORDER_ROW,
  GIFT_ROW,
  NO_GIFT,
  TOO_LONG,
  aboutDays,
  aheadNote,
  aheadRow,
  aheadTick,
  arrivalDay,
  chargeGift,
  cleanMessage,
  defaultWrap,
  giftBoxText,
  giftKey,
  giftLines,
  giftRows,
  giftTick,
  letters,
  lettersUsed,
  madeLine,
  madeText,
  madeTitle,
  messageLabel,
  nameLabel,
  readGift,
  sanitizeGift,
  wrapLabel,
  writeGift,
} from "@/lib/shop/gift";
import { NAME_RE, VARIANT_RE, cleanName, joinVariant, splitVariant, variantBase, variantFacts, variantWords } from "@/lib/shop/variant";
import { itemLabel, orderRows } from "@/lib/dashboard/order-documents";
import { isGroupIcon } from "@/lib/dashboard/aisle-words";
import { ICON_NAMES } from "@/app/fonts";
import { DEMOS_NOT_ON_HOME } from "@/components/marketing/DemoStores";
import { fakeKey } from "./support/fake-keys";

const DEMO = "kgosi-demo-handmade-gifts";
const MUG = "demo_gifts_animal-mug";
const CANDLE = "demo_gifts_soy-candle";
const SACHETS6 = "demo_gifts_sachets-6";
const SACHETS3 = "demo_gifts_sachets-3";
const HOOP = "demo_gifts_name-hoop";
const SUFFIX = randomBytes(4).toString("hex");
const storeIds: string[] = [];
const OWN = { id: "1" + "0".repeat(6) + "8", key: `merchant${SUFFIX}`, pass: fakeKey("sk", "test", `gf${SUFFIX}`) };
const shopper = { name: "Thabo N", email: "thabo@example.com", phone: "0820000000", address: "1 Test Street, Hatfield" };

let gifts: { id: string; slug: string };
let ids: { mug: string; candle: string; plain: string };
let wraps: { kraft: string; cloth: string };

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

beforeAll(async () => {
  document.cookie = "kgosi-count-visits=0; Path=/";
  process.env.PAYFAST_MODE = "sandbox";
  const s = await prisma.store.create({
    data: {
      slug: `gf-own-${SUFFIX}`,
      name: `Gifts ${SUFFIX}`,
      kind: "Handmade gifts",
      deliveryCents: 8500,
      deliveryTime: "2 to 3 working days",
      deliveryMaxDays: 3,
      giftMessageMax: 200,
      giftLine: "Kraft paper, string and your message, handwritten.",
      giftNote: "We write it by hand on the card.",
      splitShipCents: 6500,
      contactEmail: "hello@gifts.example",
      payfastMerchantId: OWN.id,
      payfastMerchantKey: OWN.key,
      payfastPassphrase: encryptSecret(OWN.pass),
      subscription: { create: { plan: "starter", status: "active", amountCents: 57500, complimentary: true } },
      giftWraps: {
        create: [
          { name: "No wrapping", line: "Sent in our plain box", priceCents: 0, sortOrder: 0 },
          { name: "Kraft paper and string", line: "With a dried flower on top", priceCents: 3500, sortOrder: 1 },
          { name: "Cloth wrap they can use again", line: "Cotton", priceCents: 6000, sortOrder: 2 },
        ],
      },
    },
    include: { giftWraps: { orderBy: { sortOrder: "asc" } } },
  });
  gifts = s;
  storeIds.push(s.id);
  wraps = { kraft: s.giftWraps[1].id, cloth: s.giftWraps[2].id };
  const mug = await prisma.storeProduct.create({
    data: {
      storeId: s.id, slug: "mug", name: "Animal mug", shortName: "mug", priceCents: 26000, stock: 6, makeDays: 5, personaliseMax: 12, personaliseLabel: "Name on the mug",
      sizes: { create: [{ label: "Cat", stock: 3, sortOrder: 0 }, { label: "Bear", stock: 3, sortOrder: 1 }] },
    },
  });
  const candle = await prisma.storeProduct.create({ data: { storeId: s.id, slug: "candle", name: "Soy candle", shortName: "candle", priceCents: 18500, stock: 9 } });
  const plain = await prisma.storeProduct.create({ data: { storeId: s.id, slug: "bowl", name: "Bowl", priceCents: 10000, stock: 9 } });
  ids = { mug: mug.id, candle: candle.id, plain: plain.id };
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

afterAll(async () => {
  await prisma.paymentEvent.deleteMany({ where: { refId: { in: (await prisma.storeOrder.findMany({ where: { storeId: { in: storeIds } }, select: { reference: true } })).map((o) => o.reference) } } });
  await prisma.storeOrder.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
});

describe("the Handmade gifts kind on the Categories template", () => {
  it("runs on the Grocery template with its own look, and Home decor keeps its own", () => {
    expect(CATEGORY_SHELF_KINDS).toContain("Handmade gifts");
    expect(isCategoryShelfKind(" Handmade gifts ")).toBe(true);
    const look = shelfLook("Handmade gifts")!;
    expect(look).toMatchObject({ heroKicker: "Handmade gifts", sortLabel: "Newest", filterLabel: "Occasion, under R300", note: "Ready to send or made for you" });
    expect(look.special).toEqual({ menu: "Gift wrap", footer: "Gift wrap and messages", path: "gift" });
    expect(look.gift).toMatchObject({ page: "wrap", heroSecondary: "Gift wrap and messages", chips: "cardLine", pdpGift: "box", bagTick: "wrap", messageLabel: "Your message" });
    expect(look.list.text).toBe("A message when new pieces are ready, and nothing else.");
    // Home decor has no gift parts, and its filters are as they were.
    expect(SHELF_LOOKS["Home decor"].gift).toBeUndefined();
    expect(shelfFilters("Colour, material, size").map((f) => f.label)).toEqual(["Colour, material, size", "On sale", "In stock", "On sale, in stock"]);
    expect(shelfFilters("Occasion, under R300", ["under300"]).map((f) => f.label)).toEqual(["Occasion, under R300", "Under R300", "On sale", "In stock", "On sale, in stock"]);
  });

  it("draws every category icon and keeps the store off the Kgosi home until step 17", () => {
    for (const icon of ["home", "edit", "coffee", "spa", "brush", "carpenter", "redeem", "mail", "schedule", "event"]) {
      expect(ICON_NAMES as readonly string[]).toContain(icon);
    }
    for (const icon of ["home", "edit", "coffee", "spa", "brush", "carpenter", "redeem", "mail"]) expect(isGroupIcon(icon)).toBe(true);
    expect(DEMOS_NOT_ON_HOME).toContain(DEMO);
  });

  it("links to a category by name, the first one (with an age) or the gift page", () => {
    const cats = [{ id: "a b", name: "Home & living" }, { id: "p", name: "Personalised" }];
    expect(shelfToHref("s", { first: true }, cats)).toBe("/s/categories/a%20b");
    expect(shelfToHref("s", { first: true, age: "3-5" }, cats)).toBe("/s/categories/a%20b?age=3-5");
    expect(shelfToHref("s", { category: "Personalised" }, cats)).toBe("/s/categories/p");
    expect(shelfToHref("s", { category: "Nope" }, cats)).toBe("/s/categories");
    expect(shelfToHref("s", { first: true }, [])).toBe("/s/categories");
    expect(shelfToHref("s", { path: "gift" }, cats)).toBe("/s/gift");
  });
});

describe("the demo store from its migration", () => {
  it("is named as drawn, in the drawn colours, with its wraps, fees and town", async () => {
    const s = await prisma.store.findUniqueOrThrow({ where: { slug: DEMO }, include: { giftWraps: { orderBy: { sortOrder: "asc" } } } });
    expect(s).toMatchObject({
      name: "Kgosi demo: Handmade gifts", kind: "Handmade gifts", isDemo: true, status: "open", colorPrimary: "#8A3B2E", colorBackground: "#F6F0E6",
      deliveryCents: 8500, freeDeliveryFromCents: null, deliveryTime: "2 to 3 working days", deliveryMaxDays: 3, town: "Pretoria",
      giftMessageMax: 200, giftNote: "We write it by hand on the card.", splitShipCents: 6500, usePlatformSandbox: true,
    });
    expect(s.giftWraps.map((w) => [w.name, w.line, w.priceCents])).toEqual([
      ["No wrapping", "Sent in our plain box", 0],
      ["Kraft paper and string", "With a dried flower on top", 3500],
      ["Cloth wrap they can use again", "Cotton, in terracotta or oat", 6000],
    ]);
    // Drawn photos are served from the site (migration 20270101000100_demo_store_photos); the rest show the no-photo card.
    const products = await prisma.storeProduct.findMany({ where: { storeId: s.id } });
    expect(products.every((x) => (x.imageUrl === null || x.imageUrl.startsWith("/demo/handmade-gifts/")) && x.hoverImageUrl === null && x.galleryUrls.length === 0)).toBe(true);
    expect(s.heroImageUrl).toBe("/demo/handmade-gifts/hero.webp");
    // Every product id fits the bag's id check.
    expect(sanitizeCart(products.map((d) => ({ productId: d.id, size: "", qty: 1 }))).length).toBe(products.length);
    expect(products.every((x) => !/sir miyaki/i.test(`${x.name} ${x.description}`))).toBe(true);
  });
});

describe("GF-home", () => {
  it("draws the hero, the Making time card, the categories, the collection, the need band and the list band", async () => {
    const { container } = await inStore(DEMO, StoreHomePage(p(DEMO)));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Made by hand, finished with a name.");
    expect(screen.getByText("This is a demo store to show what a handmade gift shop looks like on Kgosi.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Shop the collection/ })).toHaveAttribute("href", `/${DEMO}/categories/demo_gifts_home-living`);
    expect(screen.getAllByRole("link", { name: "Gift wrap and messages" })[0]).toHaveAttribute("href", `/${DEMO}/gift`);
    expect(screen.getByText("Making time")).toBeInTheDocument();
    expect(screen.getByText("Made to order")).toBeInTheDocument();
    expect(screen.getByText("Ready to send: 1 to 2 days. Personalised: 5 to 7 days. Every bag shows the day your gift arrives.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See what can go today" })).toHaveAttribute("href", `/${DEMO}/categories/demo_gifts_home-living`);
    // The about band.
    expect(screen.getByText(/Everything is made in our studio in Pretoria\./)).toBeInTheDocument();
    // Shop by category: the drawn counts.
    const tiles = container.querySelectorAll(`a[href^="/${DEMO}/categories/"]`);
    const counts = [...tiles].map((t) => t.textContent).filter((t) => t?.includes("in the demo"));
    expect(counts.slice(0, 8)).toEqual([
      "homeHome & living4 items in the demo",
      "editPersonalised2 items in the demo",
      "coffeeMugs & ceramics1 item in the demo",
      "spaCandles & scents2 items in the demo",
      "brushEmbroidery1 item in the demo",
      "carpenterWood & carving1 item in the demo",
      "redeemGift boxes1 item in the demo",
      "mailCards & wrapEmpty in the demo",
    ]);
    // The collection: six pieces, by the first part of each card's line.
    const collection = screen.getByRole("heading", { name: "The collection" }).closest("section")!;
    expect(within(collection).getByText("Index · 6 items")).toBeInTheDocument();
    expect(within(collection).getAllByRole("link").filter((a) => !a.getAttribute("href")?.includes("/p/")).map((a) => a.textContent)).toEqual([
      "All (6)", "Personalised (2)", "Ready to send (3)", "One of a kind (1)",
    ]);
    const cards = within(collection).getAllByRole("link").filter((a) => a.getAttribute("href")?.includes("/p/"));
    expect(cards.map((c) => c.textContent)).toEqual([
      "Add a nameHand-built animal mugR260Personalised · Made in 5 days",
      "Hand-poured soy candleR185Ready to send · 200 g · Fig and amber",
      "Add a nameEmbroidered hoop with a nameR420Personalised · Made in 7 days",
      "Lavender sachets, set of 3R120Ready to send · Cotton and lavender",
      "Gift boxGift box: candle, salts, straw starsR450Ready to send · Gift wrapped",
      "One of a kindOnly 1Carved wooden elephantR295One of a kind · Pine",
    ]);
    // Find the right gift: three tiles, each with its drawn product's photo.
    const band = screen.getByRole("heading", { name: "Find the right gift" }).closest("section")!;
    expect(within(band).getByText("Shop by need")).toBeInTheDocument();
    expect(within(band).getAllByRole("link").map((a) => [a.textContent, a.getAttribute("href")])).toEqual([
      ["PersonalisedAdd a name", `/${DEMO}/categories/demo_gifts_personalised`],
      ["Ready to sendLeaves in 2 days", `/${DEMO}/categories/demo_gifts_home-living`],
      ["Gift boxesWrapped for you", `/${DEMO}/gift`],
    ]);
    expect([...band.querySelectorAll("img")].map((i) => [i.getAttribute("src"), i.getAttribute("loading"), i.getAttribute("width"), i.getAttribute("height")])).toEqual(
      ["embroidered-hoop-with-a-name", "hand-poured-soy-candle", "gift-box-candle-salts-straw-stars"].map((f) => [`/demo/handmade-gifts/${f}.webp`, "lazy", "600", "800"]),
    );
    // The band sits after the collection, and no set band is drawn.
    expect(collection.compareDocumentPosition(band) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.queryByText("Goes together")).toBeNull();
    expect(screen.getByText("A message when new pieces are ready, and nothing else.")).toBeInTheDocument();
    // The menu, the footer's Shop column and its town.
    const nav = screen.getByRole("navigation", { name: "Primary" });
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(["Categories", "Home & living", "Gift wrap"]);
    expect(screen.getByText(/© \d{4} Kgosi demo: Handmade gifts · Pretoria/)).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Sir Miyaki/i);
  });

  it("makes card-line chips that lead to a category of that name, else All categories", () => {
    const aisles: GroceryAisle[] = [{ id: "pz", name: "Personalised", icon: "edit", showInBar: true, subs: [] }];
    const items = [{ kicker: "Personalised · Made in 5 days" }, { kicker: "Ready to send" }, { kicker: "" }] as never;
    expect(cardLineChips("s", items, aisles)).toEqual([
      { label: "All (3)", href: "/s/categories", on: true },
      { label: "Personalised (1)", href: "/s/categories/pz", on: false },
      { label: "Ready to send (1)", href: "/s/categories", on: false },
    ]);
  });
});

describe("GF-categories and GF-shop", () => {
  it("lists every category with its drawn count", async () => {
    await inStore(DEMO, StoreCategoriesPage(p(DEMO)));
    expect(screen.getByRole("link", { name: /^Personalised2 items ?in the demo$/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Cards & wrapEmpty ?in the demo$/ })).toBeInTheDocument();
  });

  it("draws Home & living with its sub-categories, the day box, the toolbar and the four pieces, newest first", async () => {
    await inStore(DEMO, StoreCategoryPage({ params: Promise.resolve({ store: DEMO, category: "demo_gifts_home-living" }), searchParams: Promise.resolve({}) }));
    expect(screen.getByText("Category · 4 items")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Home & living");
    expect(screen.getAllByRole("link").filter((a) => /\(\d\)$/.test(a.textContent ?? "")).map((a) => a.textContent)).toEqual([
      "All (4)", "Mugs (1)", "Candles and scents (2)", "Wood (1)",
    ]);
    expect(screen.getByText("Need it by a certain day?")).toBeInTheDocument();
    expect(screen.getByText("Ready to send pieces leave in 1 to 2 days. Personalised pieces take 5 to 7 days to make first.")).toBeInTheDocument();
    expect(screen.queryByText("Age")).toBeNull();
    expect(screen.getByLabelText("Sort")).toHaveValue("newest");
    expect(screen.getAllByText("Occasion, under R300").length).toBeGreaterThan(0);
    expect(screen.getByText("Ready to send or made for you")).toBeInTheDocument();
    const order = ["Hand-built animal mug", "Hand-poured soy candle", "Lavender sachets, set of 3", "Carved wooden elephant"];
    const names = screen.getAllByRole("link").filter((a) => a.getAttribute("href")?.includes("/p/")).map((a) => order.find((n) => a.textContent?.includes(n)));
    expect(names).toEqual(order);
    fireEvent.change(screen.getByLabelText("Filter"), { target: { value: "under300" } });
    expect(screen.getAllByRole("link").filter((a) => a.getAttribute("href")?.includes("/p/"))).toHaveLength(4);
  });

  it("filters under R300 and without small parts", () => {
    const items = [
      { price: 29_999, soldOut: false, createdAt: "", smallParts: true },
      { price: 30_000, soldOut: false, createdAt: "" },
    ] as never[];
    expect(sortAndFilter(items, "popular", "under300")).toHaveLength(1);
    expect(sortAndFilter(items, "popular", "nosmall")).toEqual([items[1]]);
  });
});

describe("GF-product", () => {
  const add = vi.fn(async () => {});
  async function open(slug: string) {
    const node = (await ProductPage({ params: Promise.resolve({ store: DEMO, product: slug }) })) as ReactNode;
    await act(async () => {
      render(<CartContext.Provider value={{ add, openDrawer: vi.fn() } as never}>{node}</CartContext.Provider>);
    });
  }

  it("draws the mug as GF-product: kicker, animals without prices, the name field, the made box, the gift box and its rows", async () => {
    await open("hand-built-animal-mug");
    expect(screen.getByText("Categories").closest("span")).toHaveTextContent("Categories / Home & living / Hand-built animal mug");
    expect(screen.getAllByText("Personalised")[0]).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Hand-built animal mug");
    expect(screen.getByText("Shaped by hand from stoneware clay, with a little face drawn on before firing. Holds 300 ml. Each one is a bit different.")).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Animal" })).toBeInTheDocument();
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual(["Cat", "Bear"]);
    fireEvent.click(screen.getByRole("radio", { name: "Bear" }));
    expect(screen.getByText("Animal: Bear")).toBeInTheDocument();
    expect(screen.getByText("Name on the mug (free, up to 12 letters)")).toBeInTheDocument();
    const field = screen.getByRole("textbox");
    expect(field).toHaveAttribute("maxLength", "12");
    expect(screen.getByText("0 of 12 letters used. We paint it exactly as you type it.")).toBeInTheDocument();
    expect(screen.queryByText("How it will look")).toBeNull();
    fireEvent.change(field, { target: { value: "Lerato" } });
    expect(screen.getByText("6 of 12 letters used. We paint it exactly as you type it.")).toBeInTheDocument();
    expect(screen.getByText("How it will look")).toBeInTheDocument();
    expect(screen.getAllByText("Lerato").some((n) => n.tagName === "SPAN")).toBe(true);
    expect(screen.getByText("Made for you in 5 working days")).toBeInTheDocument();
    expect(screen.getByText("Then 2 to 3 working days to deliver, so it arrives in about 8 working days. The bag shows the exact day.")).toBeInTheDocument();
    expect(screen.getByText("Sending it as a gift?")).toBeInTheDocument();
    expect(screen.getByText(/Add gift wrap for R35 and a handwritten card in the next step\./)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See gift options" })).toHaveAttribute("href", `/${DEMO}/gift`);
    // Made by hand and Returns open, Delivery closed, as drawn.
    expect(screen.getAllByRole("button", { expanded: true }).map((b) => b.textContent)).toEqual(["Made by handremove", "Returnsremove"]);
    expect(screen.getByRole("button", { name: /Delivery/, expanded: false })).toBeInTheDocument();
    expect(screen.getByText("Pieces with a name can only be returned if they arrive broken or faulty. Tell us within 7 days and we make a new one.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Delivery/ }));
    expect(screen.getByRole("link", { name: "See Delivery & returns." })).toBeInTheDocument();
    // Goes well with it / Make it a set, with its three named pieces.
    expect(screen.getByText("Goes well with it")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Make it a set" })).toBeInTheDocument();
    const section = screen.getByRole("heading", { name: "Make it a set" }).closest("section")!;
    expect(within(section).getAllByRole("link").map((a) => a.querySelector("span")?.textContent ?? a.textContent).length).toBe(3);
    // Add puts the pick and the name in the bag, never a price.
    fireEvent.click(screen.getByRole("button", { name: /Add to bag/ }));
    await settle();
    expect(add).toHaveBeenLastCalledWith({ productId: MUG, size: "Bear#Lerato", qty: 1 });
  });

  it("refuses a name that isn't letters, and leaves the name out when the field is empty", async () => {
    await open("hand-built-animal-mug");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "<b>x</b>" } });
    fireEvent.click(screen.getByRole("button", { name: /Add to bag/ }));
    expect(screen.getByRole("alert")).toHaveTextContent(NAME_HELP);
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /Add to bag/ }));
    await settle();
    expect(add).toHaveBeenLastCalledWith({ productId: MUG, size: "Cat", qty: 1 });
  });

  it("draws a ready-to-send piece without a name field or made box", async () => {
    await open("hand-poured-soy-candle");
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByText(/Made for you/)).toBeNull();
    expect(screen.getByText("Sending it as a gift?")).toBeInTheDocument();
  });
});

describe("names on a product (lib/shop/variant)", () => {
  it("joins, splits and words a pick with a name", () => {
    expect(joinVariant("Bear", "", "Lerato")).toBe("Bear#Lerato");
    expect(joinVariant("Large", "Sage", "Zoë")).toBe("Large|Sage#Zoë");
    expect(splitVariant("Bear#Lerato")).toEqual({ size: "Bear", colour: "", name: "Lerato" });
    expect(splitVariant("|Sage#Ann-Marie")).toEqual({ size: "", colour: "Sage", name: "Ann-Marie" });
    expect(variantBase("Bear#Lerato")).toBe("Bear");
    expect(variantWords("Bear#Lerato")).toBe("Bear · Name: Lerato");
    expect(VARIANT_RE.test("Bear#Lerato")).toBe(true);
    expect(VARIANT_RE.test("Bear#<script>")).toBe(false);
    expect(VARIANT_RE.test("Bear#" + "a".repeat(25))).toBe(false);
    expect(NAME_RE.test("O'Neil")).toBe(true);
    expect(NAME_RE.test("1st")).toBe(false);
  });

  it("cleans a name, and refuses one past the product's cap or one it doesn't take", () => {
    expect(cleanName("  Lerato   M ", 12)).toBe("Lerato M");
    expect(cleanName("", 12)).toBe("");
    expect(cleanName("Lerato", 0)).toBeNull();
    expect(cleanName("Abcdefghijklm", 12)).toBeNull();
    expect(cleanName("a&b", 12)).toBeNull();
    const mug = { priceCents: 26000, stock: 6, sizes: [{ label: "Bear", stock: 3 }], personaliseMax: 6 };
    expect(variantFacts(mug, "Bear#Leratoo")).toBeNull();
    expect(variantFacts(mug, "Bear#Leo")).toEqual({ stock: 3, priceCents: 26000 });
    expect(variantFacts({ ...mug, personaliseMax: 0 }, "Bear#Leo")).toBeNull();
    expect(itemLabel({ name: "Mug", size: "Bear", personal: "Leo", qty: 1 })).toBe("Mug, Bear, Name: Leo × 1");
  });
});

describe("the gift choice (lib/shop/gift)", () => {
  const store = {
    wraps: [
      { id: "none", name: "No wrapping", line: "", priceCents: 0 },
      { id: "kraft", name: "Kraft paper and string", line: "", priceCents: 3500 },
    ],
    messageMax: 20,
    splitShipCents: 6500,
  };
  const lines = [{ productId: "m", name: "Mug", made: true }, { productId: "c", name: "Candle", made: false }];

  it("keeps only what the browser may hold", () => {
    expect(sanitizeGift(null)).toEqual(NO_GIFT);
    expect(sanitizeGift({ wrapId: "x y", message: 5, hidePrices: "yes", forProductId: "../x", ahead: 1 })).toEqual(NO_GIFT);
    const kept = sanitizeGift({ wrapId: "kraft", message: "Hi\u0000 there\u202E" + "x".repeat(500), hidePrices: true, otherAddress: true, forProductId: "m", ahead: true });
    expect(kept).toMatchObject({ wrapId: "kraft", hidePrices: true, otherAddress: true, forProductId: "m", ahead: true });
    expect(kept.message.startsWith("Hi there")).toBe(true);
    expect(kept.message.length).toBe(400);
    expect(cleanMessage("  Line one\r\n\n\n\nLine two\u0007  ")).toBe("Line one\n\nLine two");
    expect(letters("Zoë 🎁")).toBe(5);
  });

  it("prices the store's own wrap, refuses a long message and charges Send it ahead only for a mixed bag", () => {
    expect(chargeGift(store, { ...NO_GIFT, wrapId: "kraft", message: " Happy birthday! ", hidePrices: true, forProductId: "m" }, lines)).toEqual({
      ok: true,
      charge: { wrap: { name: "Kraft paper and string", cents: 3500 }, message: "Happy birthday!", hidePrices: true, otherAddress: false, forName: "Mug", aheadCents: 0 },
    });
    // An unknown wrap is no gift; the message is not kept.
    expect(chargeGift(store, { ...NO_GIFT, wrapId: "gold", message: "x" }, lines)).toEqual({ ok: true, charge: { wrap: null, message: "", hidePrices: false, otherAddress: false, forName: "", aheadCents: 0 } });
    expect(chargeGift(store, { ...NO_GIFT, wrapId: "kraft", message: "x".repeat(21) }, lines)).toEqual({ ok: false, error: TOO_LONG });
    expect(chargeGift(store, { ...NO_GIFT, ahead: true }, lines)).toMatchObject({ ok: true, charge: { aheadCents: 6500 } });
    expect(chargeGift(store, { ...NO_GIFT, ahead: true }, [lines[0]])).toMatchObject({ ok: true, charge: { aheadCents: 0 } });
    expect(chargeGift({ ...store, splitShipCents: null }, { ...NO_GIFT, ahead: true }, lines)).toMatchObject({ ok: true, charge: { aheadCents: 0 } });
    // A store that takes no message takes no gift.
    expect(chargeGift({ ...store, messageMax: 0 }, { ...NO_GIFT, wrapId: "kraft" }, lines)).toMatchObject({ ok: true, charge: { wrap: null } });
    // A product the gift is for must be in the order.
    expect(chargeGift(store, { ...NO_GIFT, wrapId: "kraft", forProductId: "zz" }, lines)).toMatchObject({ ok: true, charge: { forName: "" } });
  });

  it("words each part as drawn", () => {
    expect(defaultWrap(store.wraps)?.id).toBe("kraft");
    expect(defaultWrap([])).toBeNull();
    expect(wrapLabel(store.wraps[0])).toBe("No wrapping");
    expect(wrapLabel(store.wraps[1])).toBe("Kraft paper and string, R35");
    expect(giftTick(3500)).toBe("Gift wrap and a card, R35");
    expect(giftBoxText(3500)).toBe("Add gift wrap for R35 and a handwritten card in the next step.");
    expect(messageLabel("Your message", 200)).toBe("Your message (up to 200 letters)");
    expect(lettersUsed(61, 200, "We write it by hand on the card.")).toBe("61 of 200 letters used. We write it by hand on the card.");
    expect(lettersUsed(1, 2, "")).toBe("1 of 2 letters used.");
    expect(letters("Happy birthday, Lerato! A bear for your morning tea. Love, Thabo")).toBe(64);
    expect(nameLabel("Name on the mug", 12)).toBe("Name on the mug (free, up to 12 letters)");
    expect(aheadTick("candle", 6500)).toBe("Send the candle ahead, R65");
    expect(aheadRow("candle")).toBe("Send the candle ahead");
    expect(aheadNote("2 to 3 working days", "mug")).toBe("It arrives in 2 to 3 working days. The mug follows when it is made.");
    expect(madeLine(5)).toBe("Made to order: 5 working days, then delivery.");
    expect(madeTitle(5)).toBe("Made for you in 5 working days");
    expect(madeText("2 to 3 working days", 8)).toBe("Then 2 to 3 working days to deliver, so it arrives in about 8 working days. The bag shows the exact day.");
    expect(aboutDays(8)).toBe("In about 8 working days");
  });

  it("counts working days in South Africa's time", () => {
    // Friday 18 Dec 2026, 10:00 SAST: two working days on is Tuesday 22 Dec.
    expect(arrivalDay(new Date("2026-12-18T08:00:00Z"), 2)).toBe("Tuesday 22 Dec");
    // Late on Sunday in UTC is already Monday in South Africa.
    expect(arrivalDay(new Date("2026-12-20T23:30:00Z"), 1)).toBe("Tuesday 22 Dec");
    expect(arrivalDay(new Date("2026-12-21T08:00:00Z"), 0)).toBe("Monday 21 Dec");
  });

  it("keeps the choice in this browser, per store", () => {
    writeGift("s1", { ...NO_GIFT, wrapId: "kraft", message: "Hi" });
    expect(readGift("s1")).toMatchObject({ wrapId: "kraft", message: "Hi" });
    expect(readGift("s2")).toEqual(NO_GIFT);
    window.localStorage.setItem(giftKey("s3"), "{not json");
    expect(readGift("s3")).toEqual(NO_GIFT);
  });

  it("lists an order's gift rows and the owner's lines, text only", () => {
    expect(giftRows({ giftWrapCents: 3500, splitShipCents: 6500 })).toEqual([{ label: GIFT_ROW, cents: 3500 }, { label: AHEAD_ORDER_ROW, cents: 6500 }]);
    expect(giftRows({})).toEqual([]);
    const o = { giftWrapName: "Kraft paper and string", giftMessage: "<b>Hi</b>", giftHidePrices: true, giftOtherAddress: true, giftFor: "Train", splitShipCents: 6500 };
    expect(giftLines(o)).toEqual(["Gift: Kraft paper and string, for Train", "Card: <b>Hi</b>", "Hide prices on the packing slip", "Sending to a different address", "Send it ahead: ready pieces go first"]);
    expect(giftLines({ ...o, giftWrapName: "", splitShipCents: 0 })).toEqual([]);
  });
});

describe("the bag check on the server (GF-bag)", () => {
  it("prices the demo bag from the store's own rows: names, made-to-order lines, the swap and the gift parts", async () => {
    const r = (await checkBagAction(DEMO, [
      { productId: MUG, size: "Bear#Lerato", qty: 1, priceCents: 1 },
      { productId: CANDLE, size: "", qty: 1 },
      { productId: SACHETS6, size: "", qty: 1 },
    ], [{ productId: HOOP, size: "" }]))!;
    expect(r.rows.map((x) => [x.name, x.kicker, x.unitCents, x.status, x.note, x.makeDays ?? null, x.personal ?? null])).toEqual([
      ["Hand-built animal mug", "Bear · Name: Lerato", 26000, "ok", "Made to order: 5 working days, then delivery.", 5, "Lerato"],
      ["Hand-poured soy candle", "Fig and amber · 200 g", 18500, "ok", "Ready to send.", null, null],
      ["Lavender sachets, set of 6", "Ready to send · Cotton and lavender", 22000, "soldout", "Ready to send.", null, null],
    ]);
    expect(r.rows[2].similar).toEqual({ productId: SACHETS3, name: "Lavender sachets, set of 3", priceCents: 12000, shortName: "set of 3" });
    expect(r.saved.map((x) => x.name)).toEqual(["Embroidered hoop with a name"]);
    expect(r.gift).toMatchObject({ giftLine: "Kraft paper, string and your message, handwritten.", splitShipCents: 6500, deliveryTime: "2 to 3 working days", deliveryMaxDays: 3 });
    expect(r.gift!.wraps.map((w) => w.priceCents)).toEqual([0, 3500, 6000]);
    expect(r.gift!.arrival).toMatch(/^[A-Z][a-z]+day \d{1,2} [A-Z][a-z]{2}$/);
    const t = bagTotals(r.rows, r.deliveryCents, r.freeFromCents, r.bigItemFeeCents, { giftCents: 3500 });
    expect(t).toEqual({ subtotal: 44500, delivery: 8500, bigItem: 0, gift: 3500, ahead: 0, total: 56500, free: false });
    expect(aheadPair(r.rows)).toMatchObject({ ready: { shortName: "candle" }, made: { shortName: "mug" } });
  });

  it("drops a name the product doesn't take, or a name too long for it", async () => {
    const r = (await checkBagAction(DEMO, [{ productId: CANDLE, size: "#Ann", qty: 1 }, { productId: MUG, size: "Bear#Abcdefghijklm", qty: 1 }], []))!;
    expect(r.rows).toEqual([]);
    const p: BagProduct = { id: "a", name: "A", href: "/a", image: "", kicker: "K", priceCents: 100, stockBySize: { "": 2 }, hasSizes: false, nameMax: 4 };
    expect(checkBag([{ productId: "a", size: "#Ann", qty: 1 }], [p])[0]).toMatchObject({ kicker: "K · Name: Ann", personal: "Ann", unitCents: 100 });
  });

  it("leaves Grocery's and Home decor's bag check without gift parts", async () => {
    expect((await checkBagAction("kgosi-demo-grocery", [], []))!.gift).toBeUndefined();
    expect((await checkBagAction("kgosi-demo-home-decor", [], []))!.gift).toBeUndefined();
  });
});

describe("GF-bag on the bag page", () => {
  const row = (x: Partial<BagRow>): BagRow => ({ id: "", productId: "", size: "", name: "", href: "/p", image: "/i", kicker: "", unitCents: 0, qty: 1, available: 9, status: "ok", had: 1, ...x });
  const swapped = row({ id: `${SACHETS3}|`, productId: SACHETS3, name: "Lavender sachets, set of 3", kicker: "Ready", unitCents: 12000, note: "Ready to send.", shortName: "set of 3" });
  const check = async (_slug: string, lines: unknown): Promise<BagCheck> => ({
    rows: [
      ...((lines as { productId: string }[]).some((l) => l.productId === SACHETS3) ? [swapped] : []),
      row({ id: `${MUG}|Bear#Lerato`, productId: MUG, size: "Bear#Lerato", name: "Hand-built animal mug", href: "/mug", kicker: "Bear · Name: Lerato", unitCents: 26000, note: "Made to order: 5 working days, then delivery.", makeDays: 5, personal: "Lerato", shortName: "mug" }),
      row({ id: `${CANDLE}|`, productId: CANDLE, name: "Hand-poured soy candle", kicker: "Fig and amber · 200 g", unitCents: 18500, note: "Ready to send.", shortName: "candle" }),
      ...((lines as { productId: string }[]).some((l) => l.productId === SACHETS6) ? [row({ id: `${SACHETS6}|`, productId: SACHETS6, name: "Lavender sachets, set of 6", kicker: "Ready to send · Cotton and lavender", unitCents: 22000, qty: 0, available: 0, status: "soldout", similar: { productId: SACHETS3, name: "Lavender sachets, set of 3", priceCents: 12000, shortName: "set of 3" } })] : []),
    ],
    saved: [row({ id: `${HOOP}|`, productId: HOOP, name: "Embroidered hoop with a name", kicker: "Personalised · Made in 7 days", unitCents: 42000 })],
    deliveryCents: 8500, freeFromCents: null, collectionOn: false, shelf: true, bigItemFeeCents: null, smallItemDays: "", bigItemDays: "",
    gift: { wraps: [{ id: "none", name: "No wrapping", line: "", priceCents: 0 }, { id: "kraft", name: "Kraft", line: "", priceCents: 3500 }], giftLine: "Kraft paper, string and your message, handwritten.", splitShipCents: 6500, deliveryTime: "2 to 3 working days", deliveryMaxDays: 3, arrival: "Tuesday 22 Dec" },
  });
  const look = { bagTick: "wrap" as const, arrivalLink: { label: "Gift options", href: `/${DEMO}/gift` }, giftHref: `/${DEMO}/gift` };

  it("draws GF-bag: the lines, the swap, Arrives together, the two ticks and the totals", async () => {
    window.localStorage.setItem(`kgosi-cart:${DEMO}`, JSON.stringify([{ productId: MUG, size: "Bear#Lerato", qty: 1 }, { productId: CANDLE, size: "", qty: 1 }, { productId: SACHETS6, size: "", qty: 1 }]));
    writeGift(DEMO, { ...NO_GIFT, wrapId: "kraft" });
    await act(async () => {
      render(<GroceryBag slug={DEMO} check={check} startWith={[]} showRecipes={false} giftLook={look} />);
    });
    await settle();
    expect(screen.getByText("Bag · 2 items to buy")).toBeInTheDocument();
    const rows = screen.getAllByTestId("bag-row");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText("Bear · Name: Lerato")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Made to order: 5 working days, then delivery.")).toBeInTheDocument();
    expect(within(rows[0]).getByRole("link", { name: "Change the name" })).toHaveAttribute("href", "/mug");
    expect(within(rows[1]).getByText("Ready to send.")).toBeInTheDocument();
    expect(within(rows[1]).queryByText(/Arrives in/)).toBeNull();
    const gone = screen.getByTestId("bag-soldout");
    expect(gone).not.toHaveClass(/gone/);
    expect(within(gone).getByText("Sold out since you added it")).toBeInTheDocument();
    expect(within(gone).getByText("A similar piece is ready: Lavender sachets, set of 3, R120.")).toBeInTheDocument();
    expect(screen.getByText("Arrives together")).toBeInTheDocument();
    expect(screen.getByText("In about 8 working days")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Gift options" })).toHaveAttribute("href", `/${DEMO}/gift`);
    expect(screen.getByRole("checkbox", { name: /Send the candle ahead, R65/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("It arrives in 2 to 3 working days. The mug follows when it is made.")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /Gift wrap and a card, R35/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("Kraft paper, string and your message, handwritten.")).toBeInTheDocument();
    expect(screen.getByText("R445")).toBeInTheDocument();
    expect(screen.getByText(GIFT_ROW).nextSibling?.textContent).toBe("R35");
    expect(screen.getByText("Delivery").nextSibling?.textContent).toBe("R85");
    expect(screen.getByText("R565")).toBeInTheDocument();
    // Send it ahead adds its fee; the wrap tick takes the wrap off.
    await act(async () => fireEvent.click(screen.getByRole("checkbox", { name: /Send the candle ahead/ })));
    expect(screen.getByText("Send the candle ahead").nextSibling?.textContent).toBe("R65");
    expect(screen.getByText("R630")).toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole("checkbox", { name: /Gift wrap and a card/ })));
    expect(screen.queryByText(GIFT_ROW)).toBeNull();
    expect(readGift(DEMO)).toMatchObject({ wrapId: "", ahead: true });
    // Swap puts the similar piece in the bag.
    await act(async () => fireEvent.click(within(gone).getByRole("button", { name: "Swap for the set of 3" })));
    expect(JSON.parse(window.localStorage.getItem(`kgosi-cart:${DEMO}`)!)).toEqual(expect.arrayContaining([{ productId: SACHETS3, size: "", qty: 1 }]));
    expect(screen.queryByTestId("bag-soldout")).toBeNull();
  });

  it("serves GF-bag's parts on the demo's bag page", async () => {
    const node = (await CartPage({ params: Promise.resolve({ store: DEMO }) })) as React.ReactElement<{ giftLook: unknown }>;
    expect(node.type).toBe(GroceryBag);
    expect(node.props.giftLook).toEqual({ bagTick: "wrap", arrivalLink: { label: "Gift options", href: `/${DEMO}/gift` }, giftHref: `/${DEMO}/gift` });
    const hd = (await CartPage({ params: Promise.resolve({ store: "kgosi-demo-home-decor" }) })) as React.ReactElement<{ giftLook: unknown }>;
    expect(hd.props.giftLook).toBeNull();
  });
});

describe("GF-gift", () => {
  it("is the demo's gift page, and no other kind has one", async () => {
    expect(await giftMetadata(p(DEMO))).toEqual({ title: "Make it a gift" });
    const node = (await GiftPage(p(DEMO))) as React.ReactElement<{ messageMax: number; note: string; messageWords: string; wraps: unknown[] }>;
    expect(node.type).toBe(GiftWrapPage);
    expect(node.props).toMatchObject({ messageMax: 200, note: "We write it by hand on the card.", messageWords: "Your message" });
    expect(node.props.wraps).toHaveLength(3);
    // GF-gift's photo is the store's hero photo.
    expect((node.props as { photo?: string | null }).photo).toBe("/demo/handmade-gifts/hero.webp");
    for (const slug of ["kgosi-demo-home-decor", "kgosi-demo-grocery", "kgosi-demo-streetwear"]) {
      const err = await GiftPage(p(slug)).then(() => "no error", (e: { digest?: string }) => String(e.digest));
      expect(err).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    }
    expect(await giftMetadata(p("kgosi-demo-grocery"))).toEqual({});
  });

  it("draws Wrapping, the message with its counter, the two ticks and the card, and saves the choice", async () => {
    await inStore(DEMO, GiftPage(p(DEMO)));
    expect(screen.getByText("Bag · Step before checkout")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Make it a gift");
    const wrapping = screen.getByRole("radiogroup", { name: "Wrapping" });
    expect(within(wrapping).getAllByRole("radio").map((r) => [r.textContent?.replace(/^radio_button_(un)?checked/, ""), r.getAttribute("aria-checked")])).toEqual([
      ["No wrappingSent in our plain box", "false"],
      ["Kraft paper and string, R35With a dried flower on top", "true"],
      ["Cloth wrap they can use again, R60Cotton, in terracotta or oat", "false"],
    ]);
    expect(screen.getByText("Your message (up to 200 letters)")).toBeInTheDocument();
    const box = screen.getByRole("textbox");
    expect(box).toHaveAttribute("maxLength", "200");
    fireEvent.change(box, { target: { value: "Happy birthday, Lerato! <img src=x onerror=alert(1)>" } });
    expect(screen.getByText("52 of 200 letters used. We write it by hand on the card.")).toBeInTheDocument();
    // The card shows the message as text, never as markup.
    expect(screen.getByText("The card in the box")).toBeInTheDocument();
    const card = screen.getByText(/Happy birthday, Lerato!/, { selector: "p" });
    expect(document.querySelector("main img")?.getAttribute("src")).toBe("/demo/handmade-gifts/hero.webp");
    expect(card.querySelector("img")).toBeNull();
    expect(card.textContent).toContain("<img src=x onerror=alert(1)>");
    expect(screen.getByRole("checkbox", { name: /Hide prices on the packing slip/ })).toHaveAttribute("aria-checked", "true");
    fireEvent.click(screen.getByRole("checkbox", { name: /Send it to a different address/ }));
    fireEvent.click(within(wrapping).getByRole("radio", { name: /Cloth wrap/ }));
    expect(screen.getByRole("link", { name: "Back to bag" })).toHaveAttribute("href", `/${DEMO}/cart`);
    fireEvent.click(screen.getByRole("button", { name: /Save and go to checkout/ }));
    expect(nav.push).toHaveBeenLastCalledWith(`/${DEMO}/checkout`);
    expect(readGift(DEMO)).toMatchObject({ wrapId: "demo_gifts_wrap_cloth", hidePrices: true, otherAddress: true, message: "Happy birthday, Lerato! <img src=x onerror=alert(1)>" });
  });

  it("says Make this shorter for a message past the cap, and keeps the choice it read", async () => {
    writeGift(DEMO, { ...NO_GIFT, wrapId: "demo_gifts_wrap_none", message: "x".repeat(201), hidePrices: false });
    await show(<GiftWrapPage slug={DEMO} wraps={[{ id: "demo_gifts_wrap_none", name: "No wrapping", line: "", priceCents: 0 }]} messageMax={200} messageWords="Your message" note="" />);
    expect(screen.getByRole("radio", { name: "No wrapping" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("checkbox", { name: /Hide prices/ })).toHaveAttribute("aria-checked", "false");
    fireEvent.click(screen.getByRole("button", { name: /Save and go to checkout/ }));
    expect(screen.getByRole("alert")).toHaveTextContent(TOO_LONG);
  });
});

describe("checkout and PayFast charge the gift as the server works it out", () => {
  it("adds the store's wrap and the Send it ahead fee, keeps the name and the card, and PayFast asks for that total", async () => {
    const placed = await placeOrder(gifts.slug, {
      ...shopper,
      lines: [{ productId: ids.mug, size: "Bear#Lerato", qty: 1 }, { productId: ids.candle, size: "", qty: 1 }],
      // The browser's prices and names are never read.
      gift: { wrapId: wraps.kraft, message: "  Happy birthday, Lerato!\u0000  ", hidePrices: true, otherAddress: true, ahead: true, priceCents: 1 },
    });
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    const order = (await loadOrder(gifts.id, placed.reference))!;
    // R260 + R185 = R445; R85 delivery; R35 wrap; R65 sent ahead.
    expect(order).toMatchObject({ subtotalCents: 44500, deliveryCents: 8500, giftWrapCents: 3500, splitShipCents: 6500, totalCents: 63000, status: "pending_payment" });
    expect(order.lines.map((l) => [l.name, l.size, l.personal]).sort()).toEqual([["Animal mug", "Bear", "Lerato"], ["Soy candle", "", ""]]);
    const full = await prisma.storeOrder.findUniqueOrThrow({ where: { id: order.id } });
    expect(full).toMatchObject({ giftWrapName: "Kraft paper and string", giftMessage: "Happy birthday, Lerato!", giftHidePrices: true, giftOtherAddress: true });
    const form = orderPayForm({ merchantId: OWN.id, merchantKey: OWN.key, passphrase: OWN.pass } as never, { ...gifts, name: "Gifts" }, order);
    expect(form.fields.find(([k]) => k === "amount")?.[1]).toBe("630.00");
    expect(orderRows({ ...full, paidAt: new Date(), lines: order.lines } as never).map((r) => [r.label, r.amount])).toEqual([
      ["Animal mug, Bear, Name: Lerato × 1", "R260"],
      ["Soy candle × 1", "R185"],
      ["Delivery", "R85"],
      [GIFT_ROW, "R35"],
      [AHEAD_ORDER_ROW, "R65"],
    ]);
  });

  it("is paid only after a verified notice for the whole total", async () => {
    const placed = await placeOrder(gifts.slug, { ...shopper, lines: [{ productId: ids.candle, size: "", qty: 1 }], gift: { wrapId: wraps.cloth } });
    expect(placed).toMatchObject({ ok: true, totalCents: 18500 + 8500 + 6000 });
    if (!placed.ok) return;
    const valid: Fetcher = vi.fn(async () => ({ ok: true, text: async () => "VALID" }));
    const notice = (amount: string): Array<[string, string]> => {
      const pairs: Array<[string, string]> = [
        ["m_payment_id", `o_${placed.reference}`], ["pf_payment_id", "1089251"], ["payment_status", "COMPLETE"], ["item_name", "Order"],
        ["amount_gross", amount], ["merchant_id", OWN.id],
      ];
      const sig = createHash("md5").update(`${paramString(pairs)}&passphrase=${pfEncode(OWN.pass)}`).digest("hex");
      return [...pairs, ["signature", sig]];
    };
    // The amount without the wrap is refused, and nothing changes.
    expect(await handleItn(notice("270.00"), { fetcher: valid })).toMatchObject({ valid: false, reason: "wrong_amount" });
    expect((await prisma.storeOrder.findFirstOrThrow({ where: { reference: placed.reference } })).status).toBe("pending_payment");
    expect(await handleItn(notice("330.00"), { fetcher: valid })).toMatchObject({ valid: true, applied: "order_paid" });
    expect((await prisma.storeOrder.findFirstOrThrow({ where: { reference: placed.reference } })).status).toBe("paid");
  });

  it("refuses a message past the store's cap and a name the product doesn't take, and ignores a wrap that isn't the store's", async () => {
    expect(await placeOrder(gifts.slug, { ...shopper, lines: [{ productId: ids.candle, size: "", qty: 1 }], gift: { wrapId: wraps.kraft, message: "x".repeat(201) } })).toEqual({
      ok: false, error: TOO_LONG, fieldErrors: { gift: TOO_LONG },
    });
    expect(await placeOrder(gifts.slug, { ...shopper, lines: [{ productId: ids.candle, size: "#Ann", qty: 1 }] })).toEqual({ ok: false, error: "Please check the name for Soy candle in your cart." });
    expect(await placeOrder(gifts.slug, { ...shopper, lines: [{ productId: ids.mug, size: "Bear#Abcdefghijklm", qty: 1 }] })).toEqual({ ok: false, error: "Please check the name for Animal mug in your cart." });
    const other = await prisma.storeGiftWrap.findFirstOrThrow({ where: { store: { slug: DEMO } }, orderBy: { priceCents: "desc" } });
    const placed = await placeOrder(gifts.slug, { ...shopper, lines: [{ productId: ids.plain, size: "", qty: 1 }], gift: { wrapId: other.id, ahead: true } });
    expect(placed).toMatchObject({ ok: true, totalCents: 10000 + 8500 });
  });

  it("refuses tampered gift input: another store's wrap, Send it ahead with nothing made to order, a name over nameMax", async () => {
    const other = await prisma.storeGiftWrap.findFirstOrThrow({ where: { store: { slug: DEMO } }, orderBy: { priceCents: "desc" } });
    const wrapped = await placeOrder(gifts.slug, { ...shopper, lines: [{ productId: ids.candle, size: "", qty: 1 }], gift: { wrapId: other.id } });
    expect(wrapped).toMatchObject({ ok: true, totalCents: 18500 + 8500 });
    if (!wrapped.ok) return;
    expect(await prisma.storeOrder.findUniqueOrThrow({ where: { reference: wrapped.reference } })).toMatchObject({ giftWrapName: "", giftWrapCents: 0 });
    const ahead = await placeOrder(gifts.slug, { ...shopper, lines: [{ productId: ids.candle, size: "", qty: 1 }, { productId: ids.plain, size: "", qty: 1 }], gift: { ahead: true } });
    expect(ahead).toMatchObject({ ok: true, totalCents: 18500 + 10000 + 8500 });
    expect(await placeOrder(gifts.slug, { ...shopper, lines: [{ productId: ids.mug, size: `Bear#${"A".repeat(13)}`, qty: 1 }] })).toEqual({ ok: false, error: "Please check the name for Animal mug in your cart." });
  });

  it("charges no gift on a Home decor store, whatever the form sends", async () => {
    const decor = await prisma.store.create({
      data: {
        slug: `gf-decor-${SUFFIX}`, name: "Decor", kind: "Home decor", deliveryCents: 9500, giftMessageMax: 200, splitShipCents: 6500,
        payfastMerchantId: OWN.id, payfastMerchantKey: OWN.key, payfastPassphrase: encryptSecret(OWN.pass),
        subscription: { create: { plan: "starter", status: "active", amountCents: 57500, complimentary: true } },
        giftWraps: { create: [{ name: "Wrap", priceCents: 3500 }] },
      },
      include: { giftWraps: true },
    });
    storeIds.push(decor.id);
    const bowl = await prisma.storeProduct.create({ data: { storeId: decor.id, slug: "bowl", name: "Bowl", priceCents: 10000, stock: 5 } });
    expect(await placeOrder(decor.slug, { ...shopper, lines: [{ productId: bowl.id, size: "", qty: 1 }], gift: { wrapId: decor.giftWraps[0].id } })).toMatchObject({ ok: true, totalCents: 19500 });
  });

  it("shows the gift rows on the order summary", async () => {
    await show(<OrderLines items={[{ key: "a", name: "Mug", size: "Bear", personal: "Leo", qty: 1, unitCents: 26000 }]} subtotalCents={26000} deliveryCents={8500} totalCents={38000} extras={giftRows({ giftWrapCents: 3500 })} />);
    expect(screen.getByText("Size Bear · Name: Leo")).toBeInTheDocument();
    expect(screen.getByText(GIFT_ROW)).toBeInTheDocument();
  });
});

describe("cards on a Categories store", () => {
  it("says Only 1 for the last piece on a gift card, and Only N left elsewhere", () => {
    const base = { id: "x", slug: "x", name: "X", priceCents: 100, compareAtCents: null, imageUrl: null, hoverImageUrl: null, galleryUrls: [], tag: "", category: "", stock: 1, createdAt: new Date(0), sizes: [], categoryId: null, subCategoryId: null, featured: false, soldBy: "each", unitAmount: null, unitApprox: false } as unknown as GroceryProduct;
    expect(groceryItem({ ...base, cardLine: "One of a kind · Pine" }, []).lowStockLabel).toBe("Only 1");
    expect(groceryItem(base, []).lowStockLabel).toBeUndefined();
    expect(groceryItem({ ...base, cardLine: "Age 3+", stock: 2 }, []).lowStockLabel).toBeUndefined();
  });
});
