// Step 16, the rest of HD-product and HD-bag: priced sizes (Small · H 22 cm,
// R320 / Large · H 32 cm, R420), colour swatches, the stars line, save for
// later, each line's delivery time, and the R350 big-item fee. The price of a
// size and the fee are worked out on the server: the bag check, checkout's
// total and the PayFast amount use them, and an order is still paid only by a
// verified notice. Grocery's and the older stores' totals are unchanged. The
// demo rows are read, never changed; the test's own stores carry a random
// suffix and are removed in afterAll.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type React from "react";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { randomBytes } from "node:crypto";

const req = vi.hoisted(() => ({ headers: new Headers({ "x-real-ip": "198.51.100.31" }) }));
vi.mock("next/headers", () => ({ headers: async () => req.headers, cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import ProductPage from "@/app/[store]/p/[product]/page";
import CartPage from "@/app/[store]/cart/page";
import { CartContext } from "@/app/cart/CartProvider";
import { checkBagAction, type BagCheck } from "@/app/[store]/cart/bag-action";
import { GroceryBag } from "@/components/storefront/GroceryBag";
import { GroceryPdp, firstSize, safeHex } from "@/components/storefront/GroceryPdp";
import { OrderLines } from "@/components/storefront/OrderLines";
import { placeOrder } from "@/lib/shop/checkout";
import { loadOrder, orderPayForm } from "@/lib/shop/order";
import { bagTotals, checkBag, sanitizeSaved, type BagRow } from "@/lib/shop/bag";
import { BIG_ITEM_ROW, arrivalRows, bigItemCharge, bigItemLine, bigItemNote, smallItemLine } from "@/lib/shop/big-item";
import { sanitizeCart } from "@/lib/shop/cart";
import { cartState, availableFor } from "@/lib/shop/view";
import { joinVariant, splitVariant, variantFacts, variantValues, variantWords, VARIANT_RE } from "@/lib/shop/variant";
import { itemLabel } from "@/lib/dashboard/order-documents";
import { fakeKey } from "./support/fake-keys";

const DEMO = "kgosi-demo-home-decor";
const VASE = "demo_home_decor_textured-stoneware-vase";
const CHAIR = "demo_home_decor_rattan-peacock-chair";
const RING = "demo_home_decor_ring-vase";
const CUSHIONS = "demo_home_decor_cushion-covers-set-of-3";
const SUFFIX = randomBytes(4).toString("hex");
const storeIds: string[] = [];
const OWN = { id: "1" + "0".repeat(6) + "9", key: `merchant${SUFFIX}`, pass: fakeKey("sk", "test", `pf${SUFFIX}`) };

let decor: { id: string; slug: string; name: string };
let grocer: { id: string; slug: string; name: string };
let ids: { vase: string; chair: string; plain: string; apples: string; heavy: string };

const shopper = { name: "Thandi M", email: "thandi@example.com", phone: "0820000000", address: "1 Test Street, Melville" };

beforeAll(async () => {
  process.env.PAYFAST_MODE = "sandbox";
  const create = (slug: string, kind: string, extra: Record<string, unknown> = {}) =>
    prisma.store.create({
      data: {
        slug,
        name: `Test ${kind}`,
        kind,
        deliveryCents: 9500,
        freeDeliveryFromCents: 150000,
        contactEmail: "hello@decor.example",
        payfastMerchantId: OWN.id,
        payfastMerchantKey: OWN.key,
        payfastPassphrase: encryptSecret(OWN.pass),
        subscription: { create: { plan: "starter", status: "active", amountCents: 57500, complimentary: true } },
        ...extra,
      },
    });
  decor = await create(`sb-decor-${SUFFIX}`, "Home decor", { bigItemFeeCents: 35000, smallItemDays: "2 to 4 working days", bigItemDays: "5 to 7 working days" });
  // A Grocery store with the same settings: no fee, whatever a product says.
  grocer = await create(`sb-grocer-${SUFFIX}`, "Grocery", { bigItemFeeCents: 35000, smallItemDays: "2 to 4 working days" });
  storeIds.push(decor.id, grocer.id);
  const vase = await prisma.storeProduct.create({
    data: {
      storeId: decor.id, slug: "vase", name: "Vase", priceCents: 42000, stock: 5, sortOrder: 0,
      sizes: { create: [{ label: "Small", detail: "H 22 cm", priceCents: 32000, stock: 3, sortOrder: 0 }, { label: "Large", detail: "H 32 cm", priceCents: 42000, stock: 2, sortOrder: 1 }] },
      colours: { create: [{ name: "Blush clay", hex: "#D9B8A6", sortOrder: 0 }, { name: "Sage", hex: "#A7B3A0", sortOrder: 1 }] },
    },
  });
  const chair = await prisma.storeProduct.create({ data: { storeId: decor.id, slug: "chair", name: "Rattan peacock chair", shortName: "Rattan chair", bigItem: true, bagLine: "Living room · Big item", priceCents: 395000, stock: 4, sortOrder: 1 } });
  const plain = await prisma.storeProduct.create({ data: { storeId: decor.id, slug: "bowl", name: "Bowl", cardLine: "Kitchen · Clay", priceCents: 10000, stock: 9, sortOrder: 2 } });
  const apples = await prisma.storeProduct.create({ data: { storeId: grocer.id, slug: "apples", name: "Apples", priceCents: 3000, stock: 20 } });
  const heavy = await prisma.storeProduct.create({ data: { storeId: grocer.id, slug: "sack", name: "Potatoes (10 kg)", bigItem: true, priceCents: 9000, stock: 20 } });
  ids = { vase: vase.id, chair: chair.id, plain: plain.id, apples: apples.id, heavy: heavy.id };
});

afterEach(() => cleanup());

afterAll(async () => {
  await prisma.storeOrder.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
});

describe("a pick: a size, a colour or both (lib/shop/variant)", () => {
  const p = { priceCents: 42000, stock: 5, sizes: [{ label: "Small", stock: 3, priceCents: 32000 }, { label: "Large", stock: 0, priceCents: null }], colours: [{ name: "Sage" }] };

  it("joins, splits and words a pick", () => {
    expect(joinVariant("Large", "Sage")).toBe("Large|Sage");
    expect(joinVariant("Large", "")).toBe("Large");
    expect(splitVariant("Large|Blush clay")).toEqual({ size: "Large", colour: "Blush clay", name: "" });
    expect(splitVariant("|Sage")).toEqual({ size: "", colour: "Sage", name: "" });
    expect(splitVariant("M")).toEqual({ size: "M", colour: "", name: "" });
    expect(variantWords("Large|Blush clay")).toBe("Large · Blush clay");
    expect(variantWords("|Sage")).toBe("Sage");
    expect(variantWords("")).toBe("");
  });

  it("takes each size's own price and stock, and refuses a pick the product lacks", () => {
    expect(variantFacts(p, "Small|Sage")).toEqual({ stock: 3, priceCents: 32000 });
    // A size with no price of its own costs the product's price.
    expect(variantFacts(p, "Large|Sage")).toEqual({ stock: 0, priceCents: 42000 });
    expect(variantFacts(p, "Small")).toBeNull();
    expect(variantFacts(p, "Small|Bone")).toBeNull();
    expect(variantFacts(p, "Huge|Sage")).toBeNull();
    expect(variantFacts({ priceCents: 1000, stock: 4, sizes: [] }, "")).toEqual({ stock: 4, priceCents: 1000 });
    expect(variantFacts({ priceCents: 1000, stock: -2, sizes: [] }, "")).toEqual({ stock: 0, priceCents: 1000 });
    expect(variantFacts({ priceCents: 1000, stock: 4, sizes: [] }, "|Sage")).toBeNull();
    expect(variantFacts({ priceCents: 1000, stock: 4, sizes: [], colours: [{ name: "Sage" }] }, "|Sage")).toEqual({ stock: 4, priceCents: 1000 });
    expect(variantValues(p)).toEqual(["Small|Sage", "Large|Sage"]);
    expect(variantValues({ priceCents: 1, stock: 1, sizes: [] })).toEqual([""]);
    expect(variantValues({ priceCents: 1, stock: 1, sizes: [{ label: "M", stock: 1 }] })).toEqual(["M"]);
  });

  it("keeps a pick in the browser's bag only in its own shape", () => {
    expect(VARIANT_RE.test("Large|Blush clay")).toBe(true);
    expect(VARIANT_RE.test("Small")).toBe(true);
    expect(VARIANT_RE.test("Large|<b>")).toBe(false);
    expect(VARIANT_RE.test("Large|Sage|Bone")).toBe(false);
    expect(VARIANT_RE.test(`L|${"a".repeat(25)}`)).toBe(false);
    expect(sanitizeCart([{ productId: "a", size: "Large|Sage", qty: 1 }, { productId: "b", size: "x|1", qty: 1 }])).toEqual([{ productId: "a", size: "Large|Sage", qty: 1 }]);
    expect(sanitizeSaved([{ productId: "a", size: "Small|Blush clay" }, { productId: "b", size: "|" }])).toEqual([{ productId: "a", size: "Small|Blush clay" }]);
    expect(availableFor({ stock: 2, sizes: [], colours: [{ name: "Sage" }] }, "|Sage")).toBe(2);
  });
});

describe("HD-bag's words and sums", () => {
  it("says each line's delivery time and the summary's arrival rows", () => {
    expect(bigItemNote(35000)).toBe("Big item: two people bring it inside, R350.");
    expect(smallItemLine("2 to 4 working days")).toBe("Arrives in 2 to 4 working days.");
    expect(bigItemLine("5 to 7 working days")).toBe("Delivery in 5 to 7 working days. The store calls you to agree a day.");
    expect(arrivalRows("2 to 4 working days", "5 to 7 working days", true, ["Rattan chair"])).toEqual([
      { k: "Small items arrive", v: "2 to 4 working days" },
      { k: "Rattan chair arrives", v: "5 to 7 working days, on a day you agree" },
    ]);
    expect(arrivalRows("2 to 4 working days", "5 to 7 working days", false, ["A", "B"])).toEqual([{ k: "Big items arrive", v: "5 to 7 working days, on a day you agree" }]);
    expect(arrivalRows("", "", true, ["A"])).toEqual([]);
    expect(BIG_ITEM_ROW).toBe("Big item delivery, two people");
  });

  it("adds the fee once for a bag with a big item, and nothing for one without", () => {
    expect(bigItemCharge(true, 35000)).toBe(35000);
    expect(bigItemCharge(false, 35000)).toBe(0);
    expect(bigItemCharge(true, null)).toBe(0);
    expect(bigItemCharge(true, 0)).toBe(0);
    const product = { id: "c", name: "Chair", href: "/x", image: "", kicker: "", priceCents: 395000, stockBySize: { "": 4 }, hasSizes: false, bigItem: true, shortName: "Rattan chair" };
    const vase = { id: "v", name: "Vase", href: "/v", image: "", kicker: "k", priceCents: 42000, hasSizes: true, stockBySize: { "Small|Sage": 3 }, priceBySize: { "Small|Sage": 32000 }, kickerBySize: { "Small|Sage": "Small · Sage · H 22 cm" } };
    const rows = checkBag([{ productId: "c", size: "", qty: 2 }, { productId: "v", size: "Small|Sage", qty: 1 }], [product, vase]);
    expect(rows.map((r) => [r.unitCents, r.kicker, r.bigItem ?? false, r.shortName ?? ""])).toEqual([
      [395000, "", true, "Rattan chair"],
      [32000, "Small · Sage · H 22 cm", false, ""],
    ]);
    // R7,900 + R320, free delivery over R1,500, one R350 fee for two chairs.
    expect(bagTotals(rows, 9500, 150000, 35000)).toEqual({ subtotal: 822000, delivery: 0, bigItem: 35000, gift: 0, ahead: 0, total: 857000, free: true });
    expect(bagTotals(rows.slice(1), 9500, 150000, 35000)).toEqual({ subtotal: 32000, delivery: 9500, bigItem: 0, gift: 0, ahead: 0, total: 41500, free: false });
    // A sold-out big item pays no fee.
    expect(bagTotals([{ ...rows[0], status: "soldout" } as BagRow, rows[1]], 9500, null, 35000).bigItem).toBe(0);
  });

  it("puts the fee in the drawer's cart the checkout reads, only on a store with one", () => {
    const base = { slug: "s", compareAtCents: null, imageUrl: null, hoverImageUrl: null, galleryUrls: [], tag: "", category: "", createdAt: new Date(), sizes: [] };
    const chair = { ...base, id: "c", name: "Chair", priceCents: 100000, stock: 3, bigItem: true };
    const resolved = [{ line: { productId: "c", size: "", qty: 1 }, product: chair, available: 3 }];
    expect(cartState(resolved, 9500, 150000, 35000)).toMatchObject({ subtotal: 100000, shipping: 9500, bigItem: 35000, total: 144500 });
    expect(cartState(resolved, 9500, 150000)).toEqual(expect.not.objectContaining({ bigItem: expect.anything() }));
    expect(cartState(resolved, 9500, 150000).total).toBe(109500);
  });
});

describe("the bag check on the server (HD-bag)", () => {
  it("prices each size from the store, keeps the colour, and gives the fee and delivery times", async () => {
    const r = (await checkBagAction(
      decor.slug,
      [{ productId: ids.vase, size: "Small|Sage", qty: 1, priceCents: 1 }, { productId: ids.chair, size: "", qty: 1 }, { productId: ids.vase, size: "Large", qty: 1 }],
      [{ productId: ids.plain, size: "" }, { productId: ids.vase, size: "Large|Blush clay" }],
    )) as BagCheck;
    // "Large" without its colour is no pick the vase offers: it's dropped.
    expect(r.rows.map((x) => [x.id, x.unitCents, x.kicker, x.status])).toEqual([
      [`${ids.vase}|Small|Sage`, 32000, "Small · Sage · H 22 cm", "ok"],
      [`${ids.chair}|`, 395000, "Living room · Big item", "ok"],
    ]);
    expect(r.rows[1]).toMatchObject({ bigItem: true, shortName: "Rattan chair" });
    expect(r.saved.map((x) => [x.name, x.unitCents, x.kicker])).toEqual([
      ["Bowl", 10000, "Kitchen · Clay"],
      ["Vase", 42000, "Large · Blush clay · H 32 cm"],
    ]);
    expect(r).toMatchObject({ shelf: true, bigItemFeeCents: 35000, smallItemDays: "2 to 4 working days", bigItemDays: "5 to 7 working days" });
  });

  it("leaves a Grocery store's bag as it was: no fee, no delivery times", async () => {
    const r = (await checkBagAction(grocer.slug, [{ productId: ids.heavy, size: "", qty: 1 }, { productId: ids.apples, size: "", qty: 2 }], []))!;
    expect(r).toMatchObject({ shelf: false, bigItemFeeCents: null, smallItemDays: "", bigItemDays: "" });
    expect(r.rows.every((x) => !x.bigItem)).toBe(true);
    expect(bagTotals(r.rows, r.deliveryCents, r.freeFromCents, r.bigItemFeeCents)).toEqual({ subtotal: 15000, delivery: 9500, bigItem: 0, gift: 0, ahead: 0, total: 24500, free: false });
  });
});

describe("checkout and PayFast use the size's price and the fee, worked out on the server", () => {
  it("charges each size's own price, keeps the size and colour, and adds the fee once", async () => {
    const placed = await placeOrder(decor.slug, {
      ...shopper,
      // The browser's prices are never read.
      lines: [{ productId: ids.vase, size: "Small|Sage", qty: 2, priceCents: 1 }, { productId: ids.chair, size: "", qty: 2 }, { productId: ids.plain, size: "", qty: 1 }],
    });
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    const order = (await loadOrder(decor.id, placed.reference))!;
    // R640 + R7,900 + R100 = R8,640; free delivery; R350 once.
    expect(order).toMatchObject({ subtotalCents: 864000, deliveryCents: 0, bigItemCents: 35000, totalCents: 899000, status: "pending_payment" });
    expect(placed.totalCents).toBe(899000);
    expect(order.lines.map((l) => [l.name, l.size, l.colour, l.unitCents, l.qty]).sort()).toEqual([
      ["Bowl", "", "", 10000, 1],
      ["Rattan peacock chair", "", "", 395000, 2],
      ["Vase", "Small", "Sage", 32000, 2],
    ]);
    const form = orderPayForm({ merchantId: OWN.id, merchantKey: OWN.key, passphrase: OWN.pass } as never, decor, order);
    expect(form.fields.find(([k]) => k === "amount")?.[1]).toBe("8990.00");
  });

  it("charges no fee without a big item, and refuses a size or colour the product lacks", async () => {
    const placed = await placeOrder(decor.slug, { ...shopper, lines: [{ productId: ids.vase, size: "Large|Blush clay", qty: 1 }] });
    expect(placed).toMatchObject({ ok: true, totalCents: 42000 + 9500 });
    expect(await placeOrder(decor.slug, { ...shopper, lines: [{ productId: ids.vase, size: "Large", qty: 1 }] })).toEqual({ ok: false, error: "Please pick a colour for Vase again in your cart." });
    expect(await placeOrder(decor.slug, { ...shopper, lines: [{ productId: ids.vase, size: "Huge|Sage", qty: 1 }] })).toEqual({ ok: false, error: "Please pick a size for Vase again in your cart." });
    expect(await placeOrder(decor.slug, { ...shopper, lines: [{ productId: ids.plain, size: "|Sage", qty: 1 }] })).toEqual({ ok: false, error: "Bowl doesn't come in sizes. Please check your cart." });
    // Stock is the size's: two Large left.
    expect(await placeOrder(decor.slug, { ...shopper, lines: [{ productId: ids.vase, size: "Large|Sage", qty: 3 }] })).toEqual({ ok: false, error: "Only 2 of Vase (size Large) left. Please change the quantity." });
  });

  it("leaves Grocery's total unchanged, even for a product marked big", async () => {
    const placed = await placeOrder(grocer.slug, { ...shopper, lines: [{ productId: ids.heavy, size: "", qty: 1 }, { productId: ids.apples, size: "", qty: 2 }] });
    expect(placed).toMatchObject({ ok: true, totalCents: 15000 + 9500 });
    const order = (await loadOrder(grocer.id, (placed as { reference: string }).reference))!;
    expect(order.bigItemCents).toBe(0);
  });
});

describe("the order's summary and the owner's papers", () => {
  it("shows the fee row and the colour", () => {
    render(<OrderLines items={[{ key: "1", name: "Vase", size: "Small", colour: "Sage", qty: 1, unitCents: 32000 }]} subtotalCents={32000} deliveryCents={9500} bigItemCents={35000} totalCents={76500} />);
    expect(screen.getByText(BIG_ITEM_ROW)).toBeInTheDocument();
    expect(screen.getByText("Size Small · Sage")).toBeInTheDocument();
    cleanup();
    render(<OrderLines items={[{ key: "1", name: "Tee", size: "M", qty: 1, unitCents: 100 }]} subtotalCents={100} deliveryCents={0} totalCents={100} />);
    expect(screen.queryByText(BIG_ITEM_ROW)).toBeNull();
    expect(screen.getByText("Size M")).toBeInTheDocument();
    expect(itemLabel({ name: "Vase", size: "Large", colour: "Sage", qty: 1 })).toBe("Vase, Large, Sage × 1");
    expect(itemLabel({ name: "Tee", size: "M", qty: 2 })).toBe("Tee, M × 2");
  });
});

describe("HD-product: priced sizes, colour swatches and the stars line", () => {
  const add = vi.fn(async () => {});
  const props = {
    slug: "s", id: "v", name: "Textured stoneware vase", description: "", priceCents: 42000, compareAtCents: null, unitLine: null, kicker: "Living room",
    aislesHref: "/s/categories", aisle: null, images: ["/x.png"], stock: 12, accordions: [], related: [], wishlistHref: "/s/wishlist", shareUrl: "https://x", restock: vi.fn(),
    sizes: [{ label: "Small", detail: "H 22 cm", priceCents: 32000, stock: 6 }, { label: "Large", detail: "H 32 cm", priceCents: 42000, stock: 6 }],
    colours: [{ name: "Blush clay", hex: "#D9B8A6" }, { name: "Sage", hex: "#A7B3A0" }, { name: "Bone", hex: "#EDE6D8" }],
    rating: { avg: "4.8", count: 9 },
  };
  const view = (over: Partial<Omit<typeof props, "rating">> & { rating?: { avg: string; count: number } | null } = {}) =>
    render(<CartContext.Provider value={{ add, openDrawer: vi.fn() } as never}><GroceryPdp {...props} {...over} /></CartContext.Provider>);

  it("opens on the size at the product's price and the first colour, as drawn", () => {
    view();
    expect(screen.getByRole("radio", { name: /Large · H 32 cm/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /Small · H 22 cm/ })).toHaveAttribute("aria-checked", "false");
    expect(screen.getByRole("radio", { name: /Small · H 22 cm/ }).textContent).toBe("Small · H 22 cmR320");
    expect(screen.getByText("Colour: Blush clay")).toBeInTheDocument();
    // The price beside the name and on the picked size.
    expect(screen.getAllByText("R420").length).toBe(2);
    expect(screen.getByRole("link", { name: /4\.8 · 9 reviews/ })).toHaveAttribute("href", "#reviews");
  });

  it("shows the picked size's price and adds that size in the picked colour", async () => {
    view();
    fireEvent.click(screen.getByRole("radio", { name: /Small · H 22 cm/ }));
    fireEvent.click(screen.getByRole("radio", { name: "Sage" }));
    expect(screen.getByText("Colour: Sage")).toBeInTheDocument();
    const price = screen.getAllByText("R320");
    expect(price.length).toBe(2);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: /Add to bag/ })));
    expect(add).toHaveBeenLastCalledWith({ productId: "v", size: "Small|Sage", qty: 1 });
  });

  it("turns Add off for a sold-out size, and leaves out what isn't there", () => {
    view({ sizes: [{ label: "Small", detail: "", priceCents: 32000, stock: 0 }], colours: [], rating: null });
    expect(screen.getByRole("radio", { name: /Small/ }).textContent).toBe("SmallR320 · Sold out");
    expect(screen.getByRole("button", { name: /Add to bag/ })).toBeDisabled();
    expect(screen.queryByText(/Colour:/)).toBeNull();
    expect(screen.queryByText(/reviews/)).toBeNull();
    expect(firstSize([{ priceCents: 1, stock: 0 }, { priceCents: 2, stock: 1 }], 1)).toBe(1);
    expect(firstSize([{ priceCents: 1, stock: 0 }], 1)).toBe(0);
    expect(safeHex("#A7B3A0")).toBe("#A7B3A0");
    expect(safeHex("red;background:url(x)")).toBe("transparent");
  });

  it("draws the demo vase's sizes and swatches from its rows", async () => {
    const node = (await ProductPage({ params: Promise.resolve({ store: DEMO, product: "textured-stoneware-vase" }) })) as ReactNode;
    await act(async () => {
      render(<CartContext.Provider value={{ add, openDrawer: vi.fn() } as never}>{node}</CartContext.Provider>);
    });
    expect(screen.getAllByRole("radio").map((r) => r.textContent)).toEqual(["Small · H 22 cmR320", "Large · H 32 cmR420", "Blush clay", "Sage", "Bone"]);
    expect(screen.getByText("Colour: Blush clay")).toBeInTheDocument();
  });
});

describe("HD-bag on the bag page", () => {
  const check = async (): Promise<BagCheck> => ({
    rows: [
      { id: `${CHAIR}|`, productId: CHAIR, size: "", name: "Rattan peacock chair", href: "/c", image: "/i", kicker: "Living room · H 150 × W 95 cm · Big item", unitCents: 395000, qty: 1, available: 4, status: "ok", had: 1, bigItem: true, shortName: "Rattan chair" },
      { id: `${VASE}|Large|Blush clay`, productId: VASE, size: "Large|Blush clay", name: "Textured stoneware vase", href: "/v", image: "/i", kicker: "Large · Blush clay · H 32 cm", unitCents: 42000, qty: 1, available: 6, status: "ok", had: 1 },
      { id: `${CUSHIONS}|`, productId: CUSHIONS, size: "", name: "Linen cushion covers, set of 3", href: "/l", image: "/i", kicker: "Bone, oat and sage · 50 × 50 cm", unitCents: 69000, qty: 1, available: 10, status: "ok", had: 1 },
    ],
    saved: [{ id: `${RING}|`, productId: RING, size: "", name: "Ring vase", href: "/r", image: "/i", kicker: "Living room · H 24 cm", unitCents: 38000, qty: 1, available: 10, status: "ok", had: 1 }],
    deliveryCents: 9500, freeFromCents: 150000, collectionOn: false, shelf: true, bigItemFeeCents: 35000, smallItemDays: "2 to 4 working days", bigItemDays: "5 to 7 working days",
  });

  it("draws each line's delivery words, the arrival rows, the fee and the total as HD-bag", async () => {
    window.localStorage.setItem(
      `kgosi-cart:${DEMO}`,
      JSON.stringify([{ productId: CHAIR, size: "", qty: 1 }, { productId: VASE, size: "Large|Blush clay", qty: 1 }, { productId: CUSHIONS, size: "", qty: 1 }]),
    );
    await act(async () => {
      render(<GroceryBag slug={DEMO} check={check} startWith={[]} showRecipes={false} shopHref={`/${DEMO}/categories`} />);
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 150));
    });
    const rows = screen.getAllByTestId("bag-row");
    expect(within(rows[0]).getByText("Big item: two people bring it inside, R350.")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Delivery in 5 to 7 working days. The store calls you to agree a day.")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Large · Blush clay · H 32 cm")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Arrives in 2 to 4 working days.")).toBeInTheDocument();
    expect(within(rows[1]).getByRole("button", { name: "Save Textured stoneware vase for later" })).toBeInTheDocument();
    expect(screen.getByText("Saved for later · 1")).toBeInTheDocument();
    expect(screen.getByText("Small items arrive")).toBeInTheDocument();
    expect(screen.getByText("Rattan chair arrives")).toBeInTheDocument();
    expect(screen.getByText("5 to 7 working days, on a day you agree")).toBeInTheDocument();
    expect(screen.getByText("Delivery, free over R1,500")).toBeInTheDocument();
    expect(screen.getByText(BIG_ITEM_ROW).nextSibling?.textContent).toBe("R350");
    expect(screen.getByText("R5,060")).toBeInTheDocument();
    expect(screen.getByText("R5,410")).toBeInTheDocument();
    window.localStorage.clear();
  });

  it("serves HD-bag on the demo's bag page", async () => {
    const node = (await CartPage({ params: Promise.resolve({ store: DEMO }) })) as React.ReactElement<{ shopHref: string; emptyBody: string; showRecipes: boolean; buyAgain: unknown }>;
    expect(node.type).toBe(GroceryBag);
    expect(node.props).toMatchObject({ shopHref: `/${DEMO}/categories`, emptyBody: "Nothing in here yet.", showRecipes: false, buyAgain: null });
    // Every demo product fits the bag's id check, so each can be added.
    const demo = await prisma.storeProduct.findMany({ where: { store: { slug: DEMO } }, select: { id: true } });
    expect(sanitizeCart(demo.map((d) => ({ productId: d.id, size: "", qty: 1 }))).length).toBe(demo.length);
  });
});
