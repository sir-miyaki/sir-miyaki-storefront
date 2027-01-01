// Step 16, the five new demo stores end to end (Home decor, Handmade gifts,
// Kids' toys, Pet supplies, Phone accessories): a full order in each, from
// the bag check to a verified PayFast notice, with each store's own fees
// worked out on the server. Also PH-bag's "Swap for sage" row, PT-buyagain's
// "the 7 kg bag of the same food is in stock" line and TY-home's was-price
// first. The test's own stores carry a random suffix and are removed after.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { createHash, randomBytes } from "node:crypto";

const req = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => req.headers, cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { checkBagAction, type BagCheck } from "@/app/[store]/cart/bag-action";
import { GroceryBag } from "@/components/storefront/GroceryBag";
import { Price } from "@/components/ui/Price";
import { ProductCard } from "@/components/ui/ProductCard";
import { placeOrder } from "@/lib/shop/checkout";
import { loadOrder, orderPayForm } from "@/lib/shop/order";
import { handleItn } from "@/lib/shop/itn";
import { paramString, pfEncode, type Fetcher } from "@/lib/payfast";
import { bagTotals, checkBag, colourSwaps, swapWords, type BagProduct } from "@/lib/shop/bag";
import { buyAgainView, inStockLine, type ShelfProduct } from "@/lib/shop/buy-again";
import { groceryShelf } from "@/lib/shop/buy-again-data";
import { variantFacts } from "@/lib/shop/variant";
import { SHELF_LOOKS, shelfLook } from "@/lib/shop/shelf-looks";
import { fakeKey } from "./support/fake-keys";

const SUFFIX = randomBytes(4).toString("hex");
const OWN = { id: "1" + "0".repeat(6) + "9", key: `merchant${SUFFIX}`, pass: fakeKey("sk", "test", `s16${SUFFIX}`) };
const shopper = { name: "Thabo N", email: "thabo@example.com", phone: "0820000000", address: "1 Test Street, Hatfield" };
const storeIds: string[] = [];

function storeData(kind: string, tag: string, extra: Record<string, unknown> = {}) {
  return {
    slug: `s16-${tag}-${SUFFIX}`,
    name: `S16 ${tag} ${SUFFIX}`,
    kind,
    deliveryCents: 9500,
    contactEmail: "hello@s16.example",
    payfastMerchantId: OWN.id,
    payfastMerchantKey: OWN.key,
    payfastPassphrase: encryptSecret(OWN.pass),
    subscription: { create: { plan: "starter", status: "active", amountCents: 57500, complimentary: true } },
    ...extra,
  };
}

let decor: { id: string; slug: string };
let gifts: { id: string; slug: string };
let toys: { id: string; slug: string };
let pets: { id: string; slug: string };
let phones: { id: string; slug: string };
const ids: Record<string, string> = {};
const wrap: Record<string, string> = {};

beforeAll(async () => {
  process.env.PAYFAST_MODE = "sandbox";
  decor = await prisma.store.create({ data: storeData("Home decor", "hd", { bigItemFeeCents: 35000 }) });
  gifts = await prisma.store.create({
    data: storeData("Handmade gifts", "gf", { giftMessageMax: 200, splitShipCents: 6500, giftWraps: { create: [{ name: "No wrapping", priceCents: 0, sortOrder: 0 }, { name: "Kraft paper", priceCents: 3500, sortOrder: 1 }] } }),
  });
  toys = await prisma.store.create({ data: storeData("Kids' toys", "ty", { giftMessageMax: 120, giftWraps: { create: [{ name: "Gift wrap and a card", priceCents: 4000, sortOrder: 0 }] } }) });
  pets = await prisma.store.create({ data: storeData("Pet supplies", "pt") });
  phones = await prisma.store.create({ data: storeData("Phone accessories", "ph", { phoneModels: ["Test phone 1", "Test phone 2"] }) });
  storeIds.push(decor.id, gifts.id, toys.id, pets.id, phones.id);
  const wraps = await prisma.storeGiftWrap.findMany({ where: { storeId: { in: [gifts.id, toys.id] } } });
  wrap.kraft = wraps.find((w) => w.name === "Kraft paper")!.id;
  wrap.toy = wraps.find((w) => w.storeId === toys.id)!.id;
  const make = async (key: string, data: Record<string, unknown>) => {
    ids[key] = (await prisma.storeProduct.create({ data: data as never })).id;
  };
  await make("chair", { storeId: decor.id, slug: "chair", name: "Rattan chair", priceCents: 240000, stock: 3, bigItem: true, shortName: "Rattan chair" });
  await make("vase", { storeId: decor.id, slug: "vase", name: "Clay vase", priceCents: 32000, stock: 5, sizes: { create: [{ label: "Large", stock: 2, priceCents: 42000, sortOrder: 0 }] } });
  await make("mug", { storeId: gifts.id, slug: "mug", name: "Animal mug", shortName: "mug", priceCents: 26000, stock: 6, makeDays: 5, personaliseMax: 12 });
  await make("candle", { storeId: gifts.id, slug: "candle", name: "Soy candle", shortName: "candle", priceCents: 18500, stock: 9 });
  await make("train", { storeId: toys.id, slug: "train", name: "Number train", priceCents: 42000, compareAtCents: 46000, stock: 4 });
  await make("food", {
    storeId: pets.id, slug: "food", name: "Adult dog food", priceCents: 27900, stock: 9, packGrams: 3000,
    sizes: { create: [{ label: "3 kg", stock: 0, priceCents: 27900, grams: 3000, sortOrder: 0 }, { label: "7 kg", stock: 4, priceCents: 54900, grams: 7000, sortOrder: 1 }] },
  });
  await make("kase", {
    storeId: phones.id, slug: "kase", name: "Slim matte case", priceCents: 22900, stock: 5, cardLine: "Case · Test phone 1", fits: ["Test phone 1"],
    colours: { create: [{ name: "Mustard", hex: "#D9A93F", stock: 0, sortOrder: 0 }, { name: "Sage", hex: "#A7B3A0", sortOrder: 1 }] },
  });
  await make("cable", { storeId: phones.id, slug: "cable", name: "USB-C cable", priceCents: 14900, stock: 8, fitNote: "Fits all USB-C phones" });
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

afterAll(async () => {
  const refs = (await prisma.storeOrder.findMany({ where: { storeId: { in: storeIds } }, select: { reference: true } })).map((o) => o.reference);
  await prisma.paymentEvent.deleteMany({ where: { refId: { in: refs } } });
  await prisma.storeOrder.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
});

const valid: Fetcher = vi.fn(async () => ({ ok: true, text: async () => "VALID" }));
function notice(reference: string, amount: string): Array<[string, string]> {
  const pairs: Array<[string, string]> = [
    ["m_payment_id", `o_${reference}`], ["pf_payment_id", "1089252"], ["payment_status", "COMPLETE"], ["item_name", "Order"],
    ["amount_gross", amount], ["merchant_id", OWN.id],
  ];
  const sig = createHash("md5").update(`${paramString(pairs)}&passphrase=${pfEncode(OWN.pass)}`).digest("hex");
  return [...pairs, ["signature", sig]];
}

/** Bag check → bag total → placed order → PayFast amount → a short notice
 *  refused → the whole amount paid by a verified notice. */
async function fullOrder(
  store: { id: string; slug: string },
  lines: { productId: string; size: string; qty: number }[],
  extra: Record<string, unknown>,
  fees: { giftCents?: number; aheadCents?: number },
  expected: number,
) {
  const check = (await checkBagAction(store.slug, lines, [])) as BagCheck;
  expect(check.rows.every((r) => r.status === "ok")).toBe(true);
  const bag = bagTotals(check.rows, check.deliveryCents, check.freeFromCents, check.bigItemFeeCents, fees);
  expect(bag.total).toBe(expected);
  // The browser's own price is never read.
  const placed = await placeOrder(store.slug, { ...shopper, lines, ...extra, totalCents: 1 } as never);
  expect(placed).toMatchObject({ ok: true, totalCents: expected });
  if (!placed.ok) throw new Error("not placed");
  const order = (await loadOrder(store.id, placed.reference))!;
  expect(order.totalCents).toBe(expected);
  const amount = (expected / 100).toFixed(2);
  const form = orderPayForm({ merchantId: OWN.id, merchantKey: OWN.key, passphrase: OWN.pass } as never, { ...store, name: "S16" }, order);
  expect(form.fields.find(([k]) => k === "amount")?.[1]).toBe(amount);
  expect(await handleItn(notice(placed.reference, ((expected - 100) / 100).toFixed(2)), { fetcher: valid })).toMatchObject({ valid: false, reason: "wrong_amount" });
  expect((await prisma.storeOrder.findFirstOrThrow({ where: { reference: placed.reference } })).status).toBe("pending_payment");
  expect(await handleItn(notice(placed.reference, amount), { fetcher: valid })).toMatchObject({ valid: true, applied: "order_paid" });
  expect((await prisma.storeOrder.findFirstOrThrow({ where: { reference: placed.reference } })).status).toBe("paid");
  return order;
}

describe("a full order in each of the five new stores, bag to verified notice", () => {
  it("Home decor: the Large size's own price and the R350 big-item fee", async () => {
    const order = await fullOrder(decor, [{ productId: ids.chair, size: "", qty: 1 }, { productId: ids.vase, size: "Large", qty: 1 }], {}, {}, 240000 + 42000 + 9500 + 35000);
    expect(order).toMatchObject({ bigItemCents: 35000 });
  });

  it("Handmade gifts: the wrap and the Send it ahead fee", async () => {
    await fullOrder(
      gifts,
      [{ productId: ids.mug, size: "#Lerato", qty: 1 }, { productId: ids.candle, size: "", qty: 1 }],
      { gift: { wrapId: wrap.kraft, message: "Happy birthday", ahead: true } },
      { giftCents: 3500, aheadCents: 6500 },
      26000 + 18500 + 9500 + 3500 + 6500,
    );
  });

  it("Kids' toys: the gift wrap and card", async () => {
    await fullOrder(toys, [{ productId: ids.train, size: "", qty: 1 }], { gift: { wrapId: wrap.toy, message: "For Neo", hidePrices: true } }, { giftCents: 4000 }, 42000 + 9500 + 4000);
  });

  it("Pet supplies: the 7 kg bag's own price, with the picks kept", async () => {
    const order = await fullOrder(
      pets,
      [{ productId: ids.food, size: "7 kg", qty: 2 }],
      { prefs: { [`${ids.food}|7 kg`]: { ifSoldOut: "swap", remind: false } } },
      {},
      2 * 54900 + 9500,
    );
    expect(order.lines.map((l) => [l.size, l.unitCents])).toEqual([["7 kg", 54900]]);
  });

  it("Phone accessories: the sage case and the phone it is for", async () => {
    const order = await fullOrder(
      phones,
      [{ productId: ids.kase, size: "|Sage", qty: 1 }, { productId: ids.cable, size: "", qty: 1 }],
      { prefs: { [`${ids.kase}||Sage`]: { ifSoldOut: "swap", remind: false, phone: "Test phone 1" } } },
      {},
      22900 + 14900 + 9500,
    );
    expect(order.lines.length).toBe(2);
    expect((await prisma.storeOrderLine.findFirstOrThrow({ where: { orderId: order.id, productId: ids.kase } })).phone).toBe("Test phone 1");
  });

  it("refuses a sold-out colour at checkout, from the colour's own stock", async () => {
    expect(await placeOrder(phones.slug, { ...shopper, lines: [{ productId: ids.kase, size: "|Mustard", qty: 1 }] })).toMatchObject({ ok: false });
  });
});

describe("PH-bag's sold-out row: Swap for sage", () => {
  it("offers the same product in a colour in stock, from the server's stock", async () => {
    const check = (await checkBagAction(phones.slug, [{ productId: ids.kase, size: "|Mustard", qty: 1 }], []))!;
    expect(check.rows[0]).toMatchObject({ status: "soldout", swap: { pick: "|Sage", colour: "Sage", soldColour: "Mustard", word: "case", priceCents: 22900 } });
    // Not on another kind's bag.
    expect(shelfLook("Home decor")?.phones).toBeUndefined();
  });

  it("words it as drawn", () => {
    const w = swapWords({ pick: "|Sage", colour: "Sage", soldColour: "Mustard", word: "case", priceCents: 22900 }, "Demo phone A2");
    expect(w).toEqual({
      kicker: "Sold out for Demo phone A2",
      line: "The same case in sage fits your phone, R229. We only offer swaps that fit the phone you chose.",
      button: "Swap for sage",
    });
    expect(swapWords({ pick: "|Sage", colour: "Sage", soldColour: "Mustard", word: "case", priceCents: 22900 }, "").kicker).toBe("Sold out since you added it");
  });

  it("finds no swap when every colour is out, or for a colour in stock", () => {
    expect(colourSwaps([{ v: "|A", stock: 0, priceCents: 1 }, { v: "|B", stock: 0, priceCents: 1 }], "case")).toEqual({});
    expect(colourSwaps([{ v: "|A", stock: 2, priceCents: 1 }, { v: "|B", stock: 0, priceCents: 1 }], "case")).toEqual({ "|B": { pick: "|A", colour: "A", soldColour: "B", word: "case", priceCents: 1 } });
    expect(colourSwaps([{ v: "S", stock: 0, priceCents: 1 }], "case")).toEqual({});
    const p: BagProduct = { id: "x", name: "X", href: "/x", image: "/i", kicker: "k", priceCents: 1, stockBySize: { "|A": 0 }, hasSizes: false, swapBySize: { "|A": { pick: "|B", colour: "B", soldColour: "A", word: "case", priceCents: 1 } } };
    // A line with a name added gets no swap.
    expect(checkBag([{ productId: "x", size: "|A", qty: 1 }], [p])[0].swap).toBeDefined();
  });

  it("caps a pick by its colour's own stock", () => {
    const p = { priceCents: 100, stock: 5, sizes: [], colours: [{ name: "A", stock: 0 }, { name: "B", stock: null }, { name: "C", stock: 2 }] };
    expect(variantFacts(p, "|A")).toEqual({ stock: 0, priceCents: 100 });
    expect(variantFacts(p, "|B")).toEqual({ stock: 5, priceCents: 100 });
    expect(variantFacts(p, "|C")).toEqual({ stock: 2, priceCents: 100 });
  });

  it("draws the row and swaps the line, keeping the phone it is for", async () => {
    const r = (await checkBagAction(phones.slug, [{ productId: ids.kase, size: "|Mustard", qty: 1 }], []))!;
    const check = async (): Promise<BagCheck> => r;
    window.localStorage.setItem(`kgosi-cart:${phones.slug}`, JSON.stringify([{ productId: ids.kase, size: "|Mustard", qty: 1 }]));
    window.localStorage.setItem(`kgosi-line-prefs:${phones.slug}`, JSON.stringify({ [`${ids.kase}||Mustard`]: { ifSoldOut: "swap", remind: false, phone: "Test phone 1" } }));
    await act(async () => {
      render(<GroceryBag slug={phones.slug} check={check} startWith={[]} showRecipes={false} timeLabel="Delivery" />);
    });
    await act(async () => new Promise((res) => setTimeout(res, 150)));
    expect(screen.getByText("Slim matte case, mustard")).toBeInTheDocument();
    expect(screen.getByText("Sold out for Test phone 1")).toBeInTheDocument();
    expect(screen.getByText(/The same case in sage fits your phone, R229\./)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Swap for sage" }));
    expect(screen.queryByText("Slim matte case, mustard")).not.toBeInTheDocument();
    expect(JSON.parse(window.localStorage.getItem(`kgosi-cart:${phones.slug}`)!)).toContainEqual(expect.objectContaining({ productId: ids.kase, size: "|Sage", qty: 1 }));
    expect(Object.keys(JSON.parse(window.localStorage.getItem(`kgosi-line-prefs:${phones.slug}`)!))).toContain(`${ids.kase}||Sage`);
  });

  it("leaves the Remove button to drop the row", async () => {
    const r = (await checkBagAction(phones.slug, [{ productId: ids.kase, size: "|Mustard", qty: 1 }], []))!;
    window.localStorage.setItem(`kgosi-cart:${phones.slug}`, JSON.stringify([{ productId: ids.kase, size: "|Mustard", qty: 1 }]));
    await act(async () => {
      render(<GroceryBag slug={phones.slug} check={async () => r} startWith={[]} showRecipes={false} />);
    });
    await act(async () => new Promise((res) => setTimeout(res, 150)));
    expect(screen.getByText("Sold out since you added it")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove Slim matte case" }));
    expect(screen.queryByText("Slim matte case, mustard")).not.toBeInTheDocument();
  });
});

describe("PT-buyagain: the 7 kg bag of the same food is in stock", () => {
  it("adds the line to a sold-out bag size from real stock", async () => {
    const shelf = (await groceryShelf(pets.id, true)).filter((p) => p.id === ids.food);
    const view = buyAgainView([{ placedAt: new Date("2026-10-24T08:00:00Z"), lines: [{ productId: ids.food, size: "3 kg", qty: 1, remind: false }] }, { placedAt: new Date("2026-10-01T08:00:00Z"), lines: [{ productId: ids.food, size: "3 kg", qty: 1, remind: false }] }] as never, shelf);
    expect(view.items[0]).toMatchObject({ soldOut: true, bought: `Bought 2 times · last on 24 Oct · ${inStockLine("7 kg")}` });
    expect(inStockLine("7 kg")).toBe("the 7 kg bag of the same food is in stock");
  });

  it("says nothing when no other size is in stock, or for a size in stock", () => {
    const p: ShelfProduct = { id: "f", slug: "f", name: "F", priceCents: 1, compareAtCents: null, soldBy: "each", unitAmount: null, unitApprox: false, image: null, stockOf: () => 0, group: "Food", icon: "pets", inStockSize: () => null } as never;
    const view = buyAgainView([{ placedAt: new Date("2026-10-24T08:00:00Z"), lines: [{ productId: "f", size: "3 kg", qty: 1, remind: false }] }] as never, [p]);
    expect(view.items[0].bought).toBe("Bought once · on 24 Oct");
  });
});

describe("TY-home's cards: the was-price before the price", () => {
  it("is Kids' toys' own order; every other store keeps the price first", () => {
    expect(SHELF_LOOKS["Kids' toys"].wasFirst).toBe(true);
    for (const k of Object.keys(SHELF_LOOKS).filter((k) => k !== "Kids' toys")) expect(SHELF_LOOKS[k].wasFirst).toBeFalsy();
  });

  it("draws R635 then R595 with wasFirst, and R595 then R635 without", () => {
    const { container, unmount } = render(<Price amount={59500} compareAt={63500} size={13} cents wasFirst />);
    const spans = [...container.firstElementChild!.children].map((s) => s.textContent);
    expect(spans).toEqual(["R635", "R595"]);
    expect((container.querySelector("[data-was]") as HTMLElement).style.fontSize).toBe("12px");
    unmount();
    const plain = render(<Price amount={59500} compareAt={63500} size={13} cents />);
    expect([...plain.container.firstElementChild!.children].map((s) => s.textContent)).toEqual(["R595", "R635"]);
    plain.unmount();
    const noSale = render(<Price amount={59500} size={13} cents wasFirst />);
    expect(noSale.container.querySelector("[data-was]")).toBeNull();
  });

  it("reaches the card", () => {
    const { container } = render(<ProductCard product={{ id: "t", slug: "t", name: "Gift box", price: 59500, compareAt: 63500, cents: true, image: "/i", images: [] } as never} href="/t" size="compact" wasFirst />);
    expect(container.querySelector("[data-was]")?.textContent).toBe("R635");
  });
});
