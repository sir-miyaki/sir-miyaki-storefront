// Step 8, Grocery buy again (canvas 2 GN-buyagain, 1440 and 390): orders are
// linked to the shopper signed in at checkout (server side only), only paid
// orders count, other stores and other shoppers never show, prices and stock
// are today's, and the page's every wording line and state. Runs against the
// helper's own test database; next/headers is a cookie jar.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createHash, randomBytes } from "node:crypto";
import type { ReactNode } from "react";

const jar = vi.hoisted(() => new Map<string, string>());
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ "x-real-ip": "198.51.100.23" }),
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
import { paramString, pfEncode, type Fetcher } from "@/lib/payfast";
import { placeOrder } from "@/lib/shop/checkout";
import { handleItn } from "@/lib/shop/itn";
import { readCart, writeCart } from "@/lib/shop/cart";
import { SHOPPER_COOKIE, startShopperSession } from "@/lib/shop/shopper-auth";
import { addLastLabel, boughtLine, buyAgainPath, buyAgainView, shortDate, shownItems, type ShelfProduct } from "@/lib/shop/buy-again";
import { BAG_ROW_MAX, bagBuyAgain, buyAgainFor, paidOrders } from "@/lib/shop/buy-again-data";
import CartPage from "@/app/[store]/cart/page";
import { newReference } from "@/lib/shop/reference";
import { checkoutAction } from "@/app/[store]/checkout/actions";
import BuyAgainPage from "@/app/[store]/buy-again/page";
import { BuyAgain } from "@/components/storefront/account/BuyAgain";
import { AccountShell } from "@/components/storefront/account/AccountShell";

const SUFFIX = randomBytes(4).toString("hex");
const storeIds: string[] = [];
const OWN = { id: "1" + "0".repeat(6) + "7", key: `merchant${SUFFIX}`, pass: `pass ${SUFFIX}!` };
const valid: Fetcher = vi.fn(async () => ({ ok: true, text: async () => "VALID" }));

type Store = { id: string; slug: string };
let shop: Store;
let shop2: Store;
let tees: Store;
let straw: { id: string };
let box: { id: string };
let eggs: { id: string };
let oil: { id: string };
let potatoes: { id: string };
let other: { id: string };
let thandi: { id: string; storeId: string };
let sipho: { id: string; storeId: string };
let thandi2: { id: string; storeId: string };

function signed(pairs: Array<[string, string]>): Array<[string, string]> {
  const sig = createHash("md5").update(`${paramString(pairs)}&passphrase=${pfEncode(OWN.pass)}`).digest("hex");
  return [...pairs, ["signature", sig]];
}
const notice = (reference: string, amount: string): Array<[string, string]> => [
  ["m_payment_id", `o_${reference}`],
  ["pf_payment_id", `9${Math.floor(Math.random() * 1e8)}`],
  ["payment_status", "COMPLETE"],
  ["item_name", `Order ${reference}`],
  ["amount_gross", amount],
  ["merchant_id", OWN.id],
];

const input = (lines: { productId: string; qty: number }[]) => ({
  name: "Thandi Mokoena",
  email: "thandi@example.com",
  phone: "082 000 0000",
  address: "14 Example Street, Johannesburg, 2001, Gauteng",
  lines,
});

async function nextError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}

async function show(node: ReactNode) {
  await act(async () => {
    render(<>{node}</>);
  });
}

/** An order straight in the database, as the payment step leaves it. */
async function order(storeId: string, shopperId: string | null, at: string, lines: { productId: string; qty: number }[], status = "paid", paid = true) {
  return prisma.storeOrder.create({
    data: {
      reference: newReference(),
      storeId,
      shopperId,
      status,
      paidAt: paid ? new Date(at) : null,
      createdAt: new Date(at),
      email: "x@example.com",
      name: "X",
      subtotalCents: 100,
      totalCents: 100,
      lines: { create: lines.map((l) => ({ productId: l.productId, name: "old name", unitCents: 1, qty: l.qty })) },
    },
  });
}

const params = (store: string) => Promise.resolve({ store });

beforeAll(async () => {
  process.env.PAYFAST_MODE = "sandbox";
  const create = (slug: string, kind: string) =>
    prisma.store.create({
      data: {
        slug,
        name: `Shop ${slug}`,
        kind,
        deliveryCents: 9500,
        contactEmail: "hello@grocer.example",
        payfastMerchantId: OWN.id,
        payfastMerchantKey: OWN.key,
        payfastPassphrase: encryptSecret(OWN.pass),
        subscription: { create: { plan: "starter", status: "active", amountCents: 57500, complimentary: true } },
      },
    });
  shop = await create(`ba-${SUFFIX}`, "Grocery");
  shop2 = await create(`ba2-${SUFFIX}`, "Grocery");
  tees = await create(`ba-tee-${SUFFIX}`, "Streetwear");
  storeIds.push(shop.id, shop2.id, tees.id);
  const fruit = await prisma.storeCategory.create({ data: { storeId: shop.id, name: "Fruit", icon: "nutrition" } });
  const dairy = await prisma.storeCategory.create({ data: { storeId: shop.id, name: "Dairy & eggs", icon: "egg" } });
  const pantry = await prisma.storeCategory.create({ data: { storeId: shop.id, name: "Pantry", icon: "kitchen" } });
  const p = (data: Record<string, unknown>) => prisma.storeProduct.create({ data: { storeId: shop.id, imageUrl: "https://images.example.com/p.jpg", stock: 50, ...data } as never });
  straw = await p({ slug: "straw", name: "Strawberries", priceCents: 4500, soldBy: "kilo", unitAmount: 250, categoryId: fruit.id, category: "Fruit" });
  box = await p({ slug: "box", name: "Seasonal fruit box", priceCents: 18900, soldBy: "kilo", unitAmount: 3000, unitApprox: true, categoryId: fruit.id, category: "Fruit", stock: 1 });
  eggs = await p({ slug: "eggs", name: "Eggs (18)", priceCents: 8900, unitAmount: 18, imageUrl: null, categoryId: dairy.id, category: "Dairy & eggs" });
  potatoes = await p({ slug: "potatoes", name: "Potatoes (7 kg)", priceCents: 8900, compareAtCents: 9900, soldBy: "kilo", unitAmount: 7000, categoryId: pantry.id, category: "Pantry" });
  oil = await p({ slug: "oil", name: "Olive oil (500 ml)", priceCents: 12900, soldBy: "litre", unitAmount: 500, stock: 0, categoryId: pantry.id, category: "Pantry" });
  other = await prisma.storeProduct.create({ data: { storeId: shop2.id, slug: "milk", name: "Milk", priceCents: 2000, stock: 9 } });
  const person = (storeId: string, tag: string) =>
    prisma.shopper.create({ data: { storeId, email: `${tag}-${SUFFIX}@example.com`, firstName: "Thandi", lastName: "Mokoena", passwordHash: "x", confirmedAt: new Date() } });
  thandi = await person(shop.id, "thandi");
  sipho = await person(shop.id, "sipho");
  thandi2 = await person(shop2.id, "thandi");
});

beforeEach(() => {
  jar.clear();
  nav.push.mockReset();
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

afterAll(async () => {
  await prisma.paymentEvent.deleteMany({ where: { payload: { path: ["merchant_id"], equals: OWN.id } } }).catch(() => undefined);
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
});

describe("linking orders to shoppers at checkout", () => {
  it("records the signed-in shopper from the session, never from the form", async () => {
    jar.set(SHOPPER_COOKIE, await startShopperSession(thandi));
    const f = new FormData();
    for (const [k, v] of Object.entries({ ...input([]), shopperId: sipho.id })) if (typeof v === "string") f.set(k, v);
    f.set("lines", JSON.stringify([{ productId: straw.id, qty: 1 }]));
    const target = await nextError(checkoutAction(shop.slug, {}, f));
    const ref = target.match(/KG-[A-Z0-9]+/)![0];
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { reference: ref } })).shopperId).toBe(thandi.id);
    // placeOrder's input ignores a shopper id in the data it parses.
    const sneaky = await placeOrder(shop.slug, { ...input([{ productId: straw.id, qty: 1 }]), shopperId: sipho.id });
    expect(sneaky.ok).toBe(true);
    if (sneaky.ok) expect((await prisma.storeOrder.findUniqueOrThrow({ where: { reference: sneaky.reference } })).shopperId).toBeNull();
  });

  it("leaves a signed-out order unlinked, and won't link another store's shopper", async () => {
    const f = new FormData();
    for (const [k, v] of Object.entries(input([]))) if (typeof v === "string") f.set(k, v);
    f.set("lines", JSON.stringify([{ productId: straw.id, qty: 1 }]));
    const ref = (await nextError(checkoutAction(shop.slug, {}, f))).match(/KG-[A-Z0-9]+/)![0];
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { reference: ref } })).shopperId).toBeNull();
    const placed = await placeOrder(shop.slug, input([{ productId: straw.id, qty: 1 }]), { shopperId: thandi2.id });
    expect(placed.ok && (await prisma.storeOrder.findUniqueOrThrow({ where: { reference: placed.reference } })).shopperId).toBeNull();
    // A session from the other store opens nothing here.
    jar.set(SHOPPER_COOKIE, await startShopperSession(thandi2));
    const ref2 = (await nextError(checkoutAction(shop.slug, {}, f))).match(/KG-[A-Z0-9]+/)![0];
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { reference: ref2 } })).shopperId).toBeNull();
  });

  it("counts an order only once a verified notice pays it", async () => {
    const placed = await placeOrder(shop.slug, input([{ productId: potatoes.id, qty: 2 }]), { shopperId: sipho.id });
    if (!placed.ok) throw new Error(placed.error);
    expect(await paidOrders(shop.id, sipho.id)).toEqual([]);
    const amount = (placed.totalCents / 100).toFixed(2);
    expect((await handleItn([...notice(placed.reference, amount), ["signature", "0".repeat(32)]], { fetcher: valid })).valid).toBe(false);
    expect(await paidOrders(shop.id, sipho.id)).toEqual([]);
    expect(await handleItn(signed(notice(placed.reference, amount)), { fetcher: valid })).toMatchObject({ valid: true, applied: "order_paid" });
    const paid = await paidOrders(shop.id, sipho.id);
    expect(paid).toHaveLength(1);
    expect(paid[0].lines).toEqual([{ productId: potatoes.id, size: "", qty: 2, remind: false }]);
    // Deleting the account unlinks its orders; the store keeps them.
    const gone = await prisma.shopper.create({ data: { storeId: shop.id, email: `gone-${SUFFIX}@example.com`, firstName: "A", lastName: "B", passwordHash: "x" } });
    const o = await order(shop.id, gone.id, "2026-12-01T08:00:00Z", [{ productId: straw.id, qty: 1 }]);
    await prisma.shopper.delete({ where: { id: gone.id } });
    expect((await prisma.storeOrder.findUniqueOrThrow({ where: { id: o.id } })).shopperId).toBeNull();
  });
});

describe("what the list holds", () => {
  it("only this shopper's paid orders in this store, at today's prices and stock", async () => {
    await prisma.storeOrder.deleteMany({ where: { shopperId: thandi.id } });
    await order(shop.id, thandi.id, "2026-12-02T08:00:00Z", [{ productId: oil.id, qty: 1 }]);
    await order(shop.id, thandi.id, "2026-12-10T08:00:00Z", [{ productId: eggs.id, qty: 1 }, { productId: potatoes.id, qty: 1 }]);
    for (const day of ["03", "05"]) await order(shop.id, thandi.id, `2026-12-${day}T08:00:00Z`, [{ productId: eggs.id, qty: 1 }, { productId: straw.id, qty: 1 }]);
    await order(shop.id, thandi.id, "2026-12-08T08:00:00Z", [{ productId: eggs.id, qty: 1 }, { productId: box.id, qty: 1 }]);
    await order(shop.id, thandi.id, "2026-12-17T08:00:00Z", [{ productId: straw.id, qty: 1 }, { productId: box.id, qty: 2 }, { productId: straw.id, qty: 1 }]);
    // Never counted: unpaid, failed, cancelled (even if paid), fulfilled without a payment, another shopper, another store.
    await order(shop.id, thandi.id, "2026-12-20T08:00:00Z", [{ productId: oil.id, qty: 9 }], "pending_payment", false);
    await order(shop.id, thandi.id, "2026-12-21T08:00:00Z", [{ productId: oil.id, qty: 9 }], "failed", false);
    await order(shop.id, thandi.id, "2026-12-22T08:00:00Z", [{ productId: oil.id, qty: 9 }], "cancelled", true);
    await order(shop.id, thandi.id, "2026-12-23T08:00:00Z", [{ productId: oil.id, qty: 9 }], "fulfilled", false);
    await order(shop.id, sipho.id, "2026-12-24T08:00:00Z", [{ productId: oil.id, qty: 9 }]);
    await order(shop2.id, thandi2.id, "2026-12-24T08:00:00Z", [{ productId: other.id, qty: 9 }]);
    await order(shop2.id, thandi.id, "2026-12-24T08:00:00Z", [{ productId: other.id, qty: 9 }]);
    const v = await buyAgainFor(shop.id, thandi.id);
    expect(v.items.map((i) => [i.name, i.bought, i.unit, i.priceCents, i.compareAtCents, i.soldOut])).toEqual([
      ["Eggs (18)", "Bought 4 times · last on 10 Dec", "R4.94 each", 8900, null, false],
      ["Strawberries", "Bought 3 times · last on 17 Dec", "R180/kg", 4500, null, false],
      ["Seasonal fruit box", "Bought 2 times · last on 17 Dec", "about 3 kg", 18900, null, false],
      ["Potatoes (7 kg)", "Bought once · on 10 Dec", "R12.71/kg", 8900, 9900, false],
      ["Olive oil (500 ml)", "Bought once · on 2 Dec", "R258/litre", 12900, null, true],
    ]);
    expect(v.groups).toEqual(["Dairy & eggs", "Fruit", "Pantry"]);
    expect(v.items.find((i) => i.name === "Eggs (18)")!.icon).toBe("egg");
    expect(v.items.find((i) => i.name === "Eggs (18)")!.image).toBeNull();
    // The last order: two strawberries, two boxes but only one is left.
    expect(v.lastOrder).toEqual([
      { productId: straw.id, size: "", qty: 2, max: 20 },
      { productId: box.id, size: "", qty: 1, max: 1 },
    ]);
    expect(v.lastOrderCents).toBe(2 * 4500 + 18900);
    expect(await buyAgainFor(shop2.id, thandi.id)).toMatchObject({ items: [{ name: "Milk" }] });
    expect((await buyAgainFor(shop.id, sipho.id)).items.map((i) => i.name)).toEqual(["Potatoes (7 kg)", "Olive oil (500 ml)"]);
  });

  it("words, dates, tabs and search", () => {
    expect(shortDate(new Date("2026-12-16T22:30:00Z"))).toBe("17 Dec");
    expect(boughtLine(1, new Date("2026-12-10T08:00:00Z"))).toBe("Bought once · on 10 Dec");
    expect(boughtLine(3, new Date("2026-12-17T08:00:00Z"))).toBe("Bought 3 times · last on 17 Dec");
    expect(addLastLabel(23400)).toBe("Add your last order again · R234");
    expect(buyAgainPath("g")).toBe("/g/buy-again");
    const shelf: ShelfProduct[] = [
      { id: "a", slug: "a", name: "Rice", priceCents: 100, compareAtCents: 50, soldBy: "each", unitAmount: null, unitApprox: false, image: null, stockOf: (s) => (s === "" ? 3 : 0), group: "Pantry", icon: "kitchen" },
    ];
    const v = buyAgainView(
      [
        { placedAt: new Date("2026-12-01T08:00:00Z"), lines: [{ productId: "a", size: "", qty: 1 }, { productId: null, size: "", qty: 1 }, { productId: "gone", size: "", qty: 1 }] },
        { placedAt: new Date("2026-12-09T08:00:00Z"), lines: [{ productId: "a", size: "XL", qty: 1 }] },
      ],
      shelf,
    );
    expect(v.items.map((i) => [i.size, i.compareAtCents, i.unit, i.soldOut])).toEqual([
      ["XL", null, "each", true],
      ["", null, "each", false],
    ]);
    // The last order's only line is sold out, so there's nothing to add again.
    expect(v.lastOrder).toEqual([]);
    expect(shownItems(v.items, { kind: "last" }, "").map((i) => i.size)).toEqual(["XL"]);
    expect(shownItems(v.items, { kind: "group", group: "Pantry" }, "").length).toBe(2);
    expect(shownItems(v.items, { kind: "group", group: "Fruit" }, "").length).toBe(0);
    expect(shownItems(v.items, { kind: "most" }, " RI ").length).toBe(2);
    expect(shownItems(v.items, { kind: "most" }, "pan").length).toBe(2);
    expect(shownItems(v.items, { kind: "most" }, "milk").length).toBe(0);
    expect(buyAgainView([], shelf)).toEqual({ items: [], groups: [], lastOrder: [], lastOrderCents: 0, lastPlacedAt: null, reminder: null });
  });
});

describe("GN-buyagain page", () => {
  it("signed out opens GR-signin and comes back; other kinds 404", async () => {
    expect(await nextError(BuyAgainPage({ params: params(shop.slug) }))).toContain(`/${shop.slug}/account/signin?next=${encodeURIComponent(`/${shop.slug}/buy-again`)}`);
    expect(await nextError(BuyAgainPage({ params: params(tees.slug) }))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await nextError(BuyAgainPage({ params: params(`nope-${SUFFIX}`) }))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
  });

  it("draws the drawn mast, menu, rows and last-order button", async () => {
    jar.set(SHOPPER_COOKIE, await startShopperSession(thandi));
    await show(await BuyAgainPage({ params: params(shop.slug) }));
    expect(screen.getByText("Your account")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Buy again");
    expect(screen.queryByText(/Member since/)).toBeNull();
    const menu = screen.getByRole("navigation", { name: "Account" });
    // Returns shows with refunds open (refundsOpen(), the default).
    expect([...menu.querySelectorAll("a,button")].map((n) => n.textContent)).toEqual(["Orders", "Buy again", "Addresses", "Returns", "Details", "Sign out"]);
    expect(screen.getByRole("link", { name: "Buy again" }).getAttribute("aria-current")).toBe("page");
    expect(screen.getByText("Search what you’ve bought")).toBeTruthy();
    expect(screen.getByPlaceholderText("Eggs, rice, onions…")).toBeTruthy();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Most bought", "Last order", "Dairy & eggs", "Fruit", "Pantry"]);
    expect(screen.getByRole("tab", { name: "Most bought" }).getAttribute("aria-selected")).toBe("true");
    expect(screen.getByText("Bought 3 times · last on 17 Dec")).toBeTruthy();
    expect(screen.getByText("R99")).toBeTruthy();
    expect(screen.getByText("Sold out")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Strawberries" }).getAttribute("href")).toBe(`/${shop.slug}/p/straw`);
    expect(screen.getAllByRole("button", { name: /^Add (?!your)/ }).length).toBe(4);
    expect(screen.getByText("egg")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Add your last order again · R279" })).toBeTruthy();
    // Another shopper's and another store's orders never show.
    expect(screen.queryByText("Milk")).toBeNull();
  });

  it("tabs, search, Add and add-last respect stock", async () => {
    jar.set(SHOPPER_COOKIE, await startShopperSession(thandi));
    await show(await BuyAgainPage({ params: params(shop.slug) }));
    const names = () => screen.queryAllByRole("link").filter((a) => a.getAttribute("href")?.includes("/p/")).map((a) => a.textContent);
    fireEvent.click(screen.getByRole("tab", { name: "Last order" }));
    expect(names()).toEqual(["Strawberries", "Seasonal fruit box"]);
    fireEvent.click(screen.getByRole("tab", { name: "Pantry" }));
    expect(names()).toEqual(["Potatoes (7 kg)", "Olive oil (500 ml)"]);
    fireEvent.click(screen.getByRole("tab", { name: "Most bought" }));
    fireEvent.change(screen.getByPlaceholderText("Eggs, rice, onions…"), { target: { value: "egg" } });
    expect(names()).toEqual(["Eggs (18)"]);
    fireEvent.change(screen.getByPlaceholderText("Eggs, rice, onions…"), { target: { value: "lettuce" } });
    expect(screen.getByText("Nothing you’ve bought matches that.")).toBeTruthy();
    fireEvent.change(screen.getByPlaceholderText("Eggs, rice, onions…"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Add Eggs (18)" }));
    expect(readCart(shop.slug)).toEqual([{ productId: eggs.id, size: "", qty: 1 }]);
    // One box is in the bag already and only one is left: it stays at one.
    act(() => writeCart(shop.slug, [{ productId: box.id, size: "", qty: 1 }]));
    fireEvent.click(screen.getByRole("button", { name: "Add Seasonal fruit box" }));
    expect(readCart(shop.slug)).toEqual([{ productId: box.id, size: "", qty: 1 }]);
    fireEvent.click(screen.getByRole("button", { name: /Add your last order again/ }));
    expect(readCart(shop.slug)).toEqual([
      { productId: box.id, size: "", qty: 1 },
      { productId: straw.id, size: "", qty: 2 },
    ]);
    expect(nav.push).toHaveBeenCalledWith(`/${shop.slug}/cart`);
  });

  it("no paid orders yet: the plain stand-in, and no list", async () => {
    const fresh = await prisma.shopper.create({ data: { storeId: shop.id, email: `fresh-${SUFFIX}@example.com`, firstName: "A", lastName: "B", passwordHash: "x", confirmedAt: new Date() } });
    jar.set(SHOPPER_COOKIE, await startShopperSession(fresh));
    await show(await BuyAgainPage({ params: params(shop.slug) }));
    expect(screen.getByText("Nothing to buy again yet. What you order here will show up on this page.")).toBeTruthy();
    expect(screen.queryByRole("tablist")).toBeNull();
  });

  it("a store on hold draws nothing", async () => {
    await prisma.store.update({ where: { id: shop2.id }, data: { status: "on_hold" } });
    expect(await BuyAgainPage({ params: params(shop2.slug) })).toBeNull();
  });

  it("the shell keeps every other page's mast", async () => {
    await show(<AccountShell slug="g" name="Thandi Mokoena" email="t@example.com" since="Mar 2026" current="details"><p>x</p></AccountShell>);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Thandi Mokoena");
    expect(screen.getByRole("link", { name: "Buy again" }).getAttribute("href")).toBe("/g/buy-again");
  });

  it("renders the list without a session-backed page too", async () => {
    await show(<BuyAgain slug="g" items={[]} groups={[]} lastOrder={[]} lastOrderCents={0} />);
    expect(screen.getByText("Nothing you’ve bought matches that.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Add your last order/ })).toBeNull();
  });
});

describe("review: paid only, signed in only", () => {
  it("a fulfilled order with no payment time never shows", async () => {
    const lone = await prisma.shopper.create({ data: { storeId: shop.id, email: `lone-${SUFFIX}@example.com`, firstName: "A", lastName: "B", passwordHash: "x", confirmedAt: new Date() } });
    await order(shop.id, lone.id, "2026-12-23T08:00:00Z", [{ productId: eggs.id, qty: 1 }], "fulfilled", false);
    expect(await paidOrders(shop.id, lone.id)).toEqual([]);
    expect((await buyAgainFor(shop.id, lone.id)).items).toEqual([]);
    expect(await bagBuyAgain(shop.id, shop.slug, lone.id)).toBeNull();
    // The same order once a payment time is set does show, so only paidAt kept it out.
    await order(shop.id, lone.id, "2026-12-24T08:00:00Z", [{ productId: eggs.id, qty: 1 }], "fulfilled", true);
    expect((await buyAgainFor(shop.id, lone.id)).items.map((i) => i.name)).toEqual(["Eggs (18)"]);
  });

  it("a signed-out visit to /<store>/buy-again goes to sign-in", async () => {
    const err = await nextError(BuyAgainPage({ params: params(shop.slug) }));
    expect(err).toContain("NEXT_REDIRECT");
    expect(err).toContain(`/${shop.slug}/account/signin?next=${encodeURIComponent(buyAgainPath(shop.slug))}`);
  });
});

describe("GN-cart's Buy again row", () => {
  async function bagPage() {
    writeCart(shop.slug, [{ productId: straw.id, size: "", qty: 1 }]);
    await show(await CartPage({ params: params(shop.slug) }));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 300));
    });
  }

  it("shows the most bought products in stock, with See all and Add", async () => {
    await prisma.storeOrder.deleteMany({ where: { shopperId: thandi.id } });
    await order(shop.id, thandi.id, "2026-12-02T08:00:00Z", [{ productId: oil.id, qty: 1 }, { productId: potatoes.id, qty: 1 }]);
    for (const day of ["03", "05"]) await order(shop.id, thandi.id, `2026-12-${day}T08:00:00Z`, [{ productId: eggs.id, qty: 1 }, { productId: straw.id, qty: 1 }]);
    await order(shop.id, thandi.id, "2026-12-06T08:00:00Z", [{ productId: eggs.id, qty: 1 }, { productId: box.id, qty: 1 }]);
    const row = await bagBuyAgain(shop.id, shop.slug, thandi.id);
    expect(row!.href).toBe(`/${shop.slug}/buy-again`);
    // Olive oil is sold out, so it stays off the row; three at most.
    expect(row!.items.map((i) => [i.name, i.line, i.icon, i.image === null])).toEqual([
      ["Eggs (18)", "R89 · R4.94 each", "egg", true],
      ["Strawberries", "R45 · R180/kg", "nutrition", false],
      ["Seasonal fruit box", "R189 · about 3 kg", "nutrition", false],
    ]);
    expect(row!.items.length).toBe(BAG_ROW_MAX);
    jar.set(SHOPPER_COOKIE, await startShopperSession(thandi));
    await bagPage();
    const block = screen.getByTestId("bag-buyagain");
    expect(block.textContent).toContain("Buy again");
    expect(screen.getByRole("link", { name: "See all" }).getAttribute("href")).toBe(`/${shop.slug}/buy-again`);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add Eggs (18)" }));
    });
    expect(readCart(shop.slug).find((l) => l.productId === eggs.id)?.qty).toBe(1);
  });

  it("no row signed out, or for a shopper with no paid orders here", async () => {
    await bagPage();
    expect(screen.queryByTestId("bag-buyagain")).toBeNull();
    cleanup();
    jar.set(SHOPPER_COOKIE, await startShopperSession(sipho));
    await prisma.storeOrder.deleteMany({ where: { shopperId: sipho.id } });
    await bagPage();
    expect(screen.queryByTestId("bag-buyagain")).toBeNull();
  });

  it("a price with no unit line reads as the price alone", async () => {
    const plain = await prisma.storeProduct.create({ data: { storeId: shop.id, slug: `plain-${SUFFIX}`, name: "Bread", priceCents: 2500, stock: 5 } });
    const p = await prisma.shopper.create({ data: { storeId: shop.id, email: `plain-${SUFFIX}@example.com`, firstName: "A", lastName: "B", passwordHash: "x", confirmedAt: new Date() } });
    await order(shop.id, p.id, "2026-12-24T08:00:00Z", [{ productId: plain.id, qty: 1 }]);
    const row = await bagBuyAgain(shop.id, shop.slug, p.id);
    expect(row!.items.map((i) => i.line)).toEqual([expect.stringMatching(/^R25/)]);
  });
});

