// The Grocery bag page (step 8: GN-cart, GR-cart-empty, GR-cart-soldout,
// GR-cart-fewer, GR-cart-free): the server's check of the bag against the
// database, its words, and the page in every drawn state. Rendered against
// this branch's test database; every row made here carries a random suffix
// and is removed in afterAll.
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { randomBytes } from "node:crypto";

const req = vi.hoisted(() => ({ headers: new Headers() }));
// No shopper cookie: the cart page reads the session for GN-cart's Buy again row.
vi.mock("next/headers", () => ({ headers: async () => req.headers, cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import { MAX_LINES, MAX_QTY, cartKey, readCart } from "@/lib/shop/cart";
import {
  MAX_SENT,
  bagKickerLine,
  bagTotals,
  checkBag,
  fewerNotice,
  fewerRowNote,
  fixedLines,
  freeDeliveryNote,
  pluralName,
  readSaved,
  sanitizeSaved,
  savedKey,
  soldOutNotice,
  writeSaved,
  type BagProduct,
} from "@/lib/shop/bag";
import { amountLabel, bagKicker } from "@/lib/shop/unit-line";
import { checkBagAction, type BagCheck } from "@/app/[store]/cart/bag-action";
import { GroceryBag } from "@/components/storefront/GroceryBag";
import CartPage from "@/app/[store]/cart/page";

const SUFFIX = randomBytes(4).toString("hex");
const storeIds: string[] = [];
let grocer: { id: string; slug: string };
let street: { id: string; slug: string };
let berries: string;
let box: string;
let rice: string;
let eggs: string;
let hidden: string;
let cap: string;
let held: { id: string; slug: string };
let setup: { id: string; slug: string };

async function makeStore(tag: string, data: Record<string, unknown> = {}) {
  const s = await prisma.store.create({
    data: { slug: `gb-${tag}-${SUFFIX}`, name: `Bag ${tag}`, ...data, subscription: { create: { plan: "starter", status: "active", amountCents: 57500 } } },
  });
  storeIds.push(s.id);
  return { id: s.id, slug: s.slug };
}
const mk = (storeId: string, data: Record<string, unknown>) =>
  prisma.storeProduct.create({ data: { storeId, priceCents: 1000, ...data } as never, select: { id: true } }).then((r) => r.id);

beforeAll(async () => {
  delete process.env.RATE_LIMIT;
  grocer = await makeStore("grocer", { kind: "Grocery", deliveryCents: 9500, freeDeliveryFromCents: 150000, collectionOn: true });
  street = await makeStore("street", { kind: "Streetwear" });
  const fruit = await prisma.storeCategory.create({ data: { storeId: grocer.id, name: "Fruit & veg", subs: { create: [{ name: "Fruit" }] } }, include: { subs: true } });
  const pantry = await prisma.storeCategory.create({ data: { storeId: grocer.id, name: "Pantry" } });
  berries = await mk(grocer.id, { slug: "strawberries", name: "Strawberries", priceCents: 4500, stock: 6, categoryId: fruit.id, subCategoryId: fruit.subs[0].id, soldBy: "kilo", unitAmount: 250, imageUrl: "https://img.example.test/b.jpg" });
  box = await mk(grocer.id, { slug: "box", name: "Seasonal fruit box", priceCents: 18900, stock: 2, categoryId: fruit.id, subCategoryId: fruit.subs[0].id, soldBy: "kilo", unitAmount: 3000, unitApprox: true });
  rice = await mk(grocer.id, { slug: "rice", name: "Long-grain rice (2 kg)", priceCents: 5400, stock: 0, categoryId: pantry.id, soldBy: "kilo", unitAmount: 2000 });
  eggs = await mk(grocer.id, { slug: "eggs", name: "Eggs", stock: 3, categoryId: pantry.id, sizes: { create: [{ label: "6", stock: 3 }] } });
  cap = await mk(street.id, { slug: "cap", name: "Cap", stock: 4 });
  hidden = await mk(grocer.id, { slug: "hidden", name: "Hidden jam", stock: 9, active: false, categoryId: pantry.id });
  held = await makeStore("held", { kind: "Grocery", status: "on_hold" });
  setup = await makeStore("setup", { kind: "Grocery", status: "setup" });
  await mk(held.id, { slug: "milk", name: "Milk", stock: 5 });
  await mk(setup.id, { slug: "milk", name: "Milk", stock: 5 });
});

beforeEach(() => {
  resetRateLimits();
  window.localStorage.clear();
});
afterEach(() => cleanup());
afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
});

describe("bag words and sums", () => {
  it("shows how much one buys on the bag line", () => {
    expect(amountLabel({ soldBy: "kilo", unitAmount: 250, unitApprox: false })).toBe("250 g");
    expect(amountLabel({ soldBy: "kilo", unitAmount: 1500, unitApprox: false })).toBe("1.5 kg");
    expect(amountLabel({ soldBy: "kilo", unitAmount: 3000, unitApprox: true })).toBe("about 3 kg");
    expect(amountLabel({ soldBy: "litre", unitAmount: 500, unitApprox: false })).toBe("500 ml");
    expect(amountLabel({ soldBy: "litre", unitAmount: 1000, unitApprox: false })).toBe("1 litre");
    expect(amountLabel({ soldBy: "litre", unitAmount: 2000, unitApprox: false })).toBe("2 litres");
    expect(amountLabel({ soldBy: "litre", unitAmount: 1000, unitApprox: true })).toBe("about 1 litre");
    expect(amountLabel({ soldBy: "litre", unitAmount: 2000, unitApprox: true })).toBe("about 2 litres");
    expect(amountLabel({ soldBy: "each", unitAmount: 6, unitApprox: false })).toBeNull();
    expect(amountLabel({ soldBy: "kilo", unitAmount: null, unitApprox: false })).toBeNull();
    // GN-cart: "Fruit · 250 g · R180/kg", "Fruit · about 3 kg", "Pantry · R27/kg".
    expect(bagKicker("Fruit", { priceCents: 4500, soldBy: "kilo", unitAmount: 250, unitApprox: false })).toBe("Fruit · 250 g · R180/kg");
    expect(bagKicker("Fruit", { priceCents: 18900, soldBy: "kilo", unitAmount: 3000, unitApprox: true })).toBe("Fruit · about 3 kg");
    expect(bagKicker("Pantry", { priceCents: 5400, soldBy: "kilo", unitAmount: 2000, unitApprox: false })).toBe("Pantry · 2 kg · R27/kg");
    expect(bagKicker("Dairy", { priceCents: 8900, soldBy: "each", unitAmount: 18, unitApprox: false })).toBe("Dairy · R4.94 each");
    expect(bagKicker("Dairy", { priceCents: 8900, soldBy: "each", unitAmount: null, unitApprox: false })).toBe("Dairy");
  });

  it("has the drawn words", () => {
    expect(bagKickerLine(2, false)).toBe("Bag · 2 items");
    expect(bagKickerLine(0, false)).toBe("Bag · 0 items");
    expect(bagKickerLine(1, true)).toBe("Bag · 1 item to buy");
    expect(soldOutNotice("Strawberries")).toBe("Strawberries sold out after you added them. We took them off your total, so you won’t pay for them.");
    expect(fewerNotice("Seasonal fruit box", 2, 3)).toBe("Only 2 seasonal fruit boxes are left, so we changed 3 to 2. Your total is updated.");
    expect(fewerNotice("Seasonal fruit box", 1, 3)).toBe("Only 1 seasonal fruit box is left, so we changed 3 to 1. Your total is updated.");
    expect(fewerRowNote(2, 3)).toBe("Only 2 left. You had 3.");
    expect(freeDeliveryNote(150000)).toBe("Free on orders of R1,500 or more");
    expect(pluralName("Strawberries")).toBe("strawberries");
    expect(pluralName("Peach")).toBe("peaches");
    expect(pluralName("Berry")).toBe("berries");
    expect(pluralName("Tray")).toBe("trays");
    expect(pluralName("Long-grain rice (2 kg)")).toBe("long-grain rices (2 kg)");
  });

  it("checks lines against the products as they are now", () => {
    const products: BagProduct[] = [
      { id: "a", name: "A", href: "/s/p/a", image: "i", kicker: "k", priceCents: 1000, hasSizes: false, stockBySize: { "": 2 } },
      { id: "b", name: "B", href: "/s/p/b", image: "i", kicker: "k", priceCents: 500, hasSizes: false, stockBySize: { "": 0 } },
      { id: "c", name: "C", href: "/s/p/c", image: "i", kicker: "k", priceCents: 300, hasSizes: true, stockBySize: { M: 5 } },
    ];
    const rows = checkBag(
      [
        { productId: "a", size: "", qty: 3 },
        { productId: "b", size: "", qty: 1 },
        { productId: "c", size: "M", qty: 1 },
        { productId: "c", size: "L", qty: 1 },
        { productId: "c", size: "", qty: 1 },
        { productId: "a", size: "X", qty: 1 },
        { productId: "gone", size: "", qty: 1 },
      ],
      products,
    );
    expect(rows.map((r) => [r.id, r.status, r.qty, r.had])).toEqual([
      ["a|", "fewer", 2, 3],
      ["b|", "soldout", 0, 1],
      ["c|M", "ok", 1, 1],
    ]);
    expect(fixedLines(rows)).toEqual([
      { productId: "a", size: "", qty: 2 },
      { productId: "c", size: "M", qty: 1 },
    ]);
    expect(bagTotals(rows, 9500, null)).toEqual({ subtotal: 2300, delivery: 9500, bigItem: 0, gift: 0, ahead: 0, total: 11800, free: false });
    expect(bagTotals(rows, 9500, 2000)).toEqual({ subtotal: 2300, delivery: 0, bigItem: 0, gift: 0, ahead: 0, total: 2300, free: true });
    expect(bagTotals([], 9500, null)).toEqual({ subtotal: 0, delivery: 0, bigItem: 0, gift: 0, ahead: 0, total: 0, free: false });
  });

  it("keeps saved-for-later in the browser, cleaned", () => {
    expect(sanitizeSaved("x")).toEqual([]);
    expect(sanitizeSaved([null, { productId: "bad id!" , size: "" }, { productId: "a", size: " x" }, { productId: "a", size: 3 }, { productId: "a", size: "" }, { productId: "a", size: "" }])).toEqual([{ productId: "a", size: "" }]);
    writeSaved("s", [{ productId: "a", size: "" }]);
    expect(readSaved("s")).toEqual([{ productId: "a", size: "" }]);
    window.localStorage.setItem(savedKey("s"), "{bad");
    expect(readSaved("s")).toEqual([]);
    writeSaved("s", []);
    expect(window.localStorage.getItem(savedKey("s"))).toBeNull();
  });
});

describe("the server's check", () => {
  it("prices from the database, never from the browser", async () => {
    const r = (await checkBagAction(grocer.slug, [{ productId: berries, size: "", qty: 2, priceCents: 1 }, { productId: box, size: "", qty: 3 }, { productId: rice, size: "", qty: 1 }, { productId: eggs, size: "6", qty: 1 }], [{ productId: rice, size: "" }]))!;
    expect(r.rows.map((x) => [x.name, x.unitCents, x.status, x.qty, x.kicker])).toEqual([
      ["Strawberries", 4500, "ok", 2, "Fruit · 250 g · R180/kg"],
      ["Seasonal fruit box", 18900, "fewer", 2, "Fruit · about 3 kg"],
      ["Long-grain rice (2 kg)", 5400, "soldout", 0, "Pantry · 2 kg · R27/kg"],
      ["Eggs", 1000, "ok", 1, "Pantry"],
    ]);
    expect(r.rows[0].href).toBe(`/${grocer.slug}/p/strawberries`);
    expect(r.rows[0].image).toBe("https://img.example.test/b.jpg");
    expect(r.saved.map((x) => x.name)).toEqual(["Long-grain rice (2 kg)"]);
    expect(r).toMatchObject({ deliveryCents: 9500, freeFromCents: 150000, collectionOn: true });
  });

  it("drops an inactive product", async () => {
    const r = (await checkBagAction(grocer.slug, [{ productId: hidden, size: "", qty: 1 }, { productId: berries, size: "", qty: 1 }], [{ productId: hidden, size: "" }]))!;
    expect(r.rows.map((x) => x.name)).toEqual(["Strawberries"]);
    expect(r.saved).toEqual([]);
  });

  it("drops another store's product sent to this store", async () => {
    const r = (await checkBagAction(grocer.slug, [{ productId: cap, size: "", qty: 1 }], [{ productId: cap, size: "" }]))!;
    expect(r.rows).toEqual([]);
    expect(r.saved).toEqual([]);
  });

  it("answers nothing for an on-hold store or one still in setup", async () => {
    expect(await checkBagAction(held.slug, [], [])).toBeNull();
    expect(await checkBagAction(setup.slug, [], [])).toBeNull();
  });

  it("cuts lines past MAX_LINES and caps a quantity at MAX_QTY", async () => {
    await prisma.storeProduct.update({ where: { id: berries }, data: { stock: 99 } });
    try {
      const many = Array.from({ length: MAX_LINES + 5 }, (_, i) => ({ productId: `ghost${i}`, size: "", qty: 1 }));
      const r = (await checkBagAction(grocer.slug, [...many, { productId: berries, size: "", qty: MAX_QTY + 30 }], []))!;
      expect(r.rows).toEqual([]);
      const r2 = (await checkBagAction(grocer.slug, [{ productId: berries, size: "", qty: MAX_QTY + 30 }], []))!;
      expect(r2.rows[0].qty).toBe(MAX_QTY);
    } finally {
      await prisma.storeProduct.update({ where: { id: berries }, data: { stock: 6 } });
    }
  });

  it("refuses more than MAX_SENT items before reading them", async () => {
    const line = { productId: berries, size: "", qty: 1 };
    expect(MAX_SENT).toBe(200);
    expect(await checkBagAction(grocer.slug, Array(MAX_SENT + 1).fill(line), [])).toBeNull();
    expect(await checkBagAction(grocer.slug, [], Array(MAX_SENT + 1).fill(line))).toBeNull();
    expect(await checkBagAction(grocer.slug, Array(MAX_SENT).fill(line), Array(MAX_SENT).fill(line))).not.toBeNull();
  });

  it("limits one address on one store, apart from its other stores", async () => {
    process.env.RATE_LIMIT = "on";
    try {
      for (let i = 0; i < 120; i++) expect(await checkBagAction(grocer.slug, [], [])).not.toBeNull();
      expect(await checkBagAction(grocer.slug, [], [])).toBeNull();
      resetRateLimits();
      for (let i = 0; i < 239; i++) await checkBagAction(`gb-x${i % 3}-${SUFFIX}`, [], []);
      expect(await checkBagAction(grocer.slug, [], [])).not.toBeNull();
      expect(await checkBagAction(grocer.slug, [], [])).toBeNull();
    } finally {
      delete process.env.RATE_LIMIT;
      resetRateLimits();
    }
  });

  it("answers nothing for bad input, other kinds of store and too many checks", async () => {
    expect(await checkBagAction(42, [], [])).toBeNull();
    expect(await checkBagAction("x".repeat(61), [], [])).toBeNull();
    expect(await checkBagAction(`nope-${SUFFIX}`, [], [])).toBeNull();
    expect(await checkBagAction(street.slug, [], [])).toBeNull();
    process.env.RATE_LIMIT = "on";
    try {
      for (let i = 0; i < 240; i++) await checkBagAction(`nope-${SUFFIX}`, [], []);
      expect(await checkBagAction(grocer.slug, [], [])).toBeNull();
    } finally {
      delete process.env.RATE_LIMIT;
      resetRateLimits();
    }
  });
});

async function show(node: ReactNode) {
  let out!: ReturnType<typeof render>;
  await act(async () => {
    out = render(<>{node}</>);
  });
  // Let the check's answer and any bag fix land.
  await act(async () => {
    await new Promise((r) => setTimeout(r, 150));
  });
  await act(async () => {
    await new Promise((r) => setTimeout(r, 150));
  });
  return out;
}
const setBag = (slug: string, lines: unknown) => window.localStorage.setItem(cartKey(slug), JSON.stringify(lines));
const bag = (check: (s: string, l: unknown, v: unknown) => Promise<BagCheck | null> = checkBagAction, startWith = [{ label: "Fruit", href: "/x" }]) => (
  <GroceryBag slug={grocer.slug} check={check} startWith={startWith} showRecipes />
);

describe("the bag page", () => {
  it("GN-cart: the Delivery time row shows the given time with Change, and no row without one", async () => {
    setBag(grocer.slug, [{ productId: berries, size: "", qty: 1 }]);
    await show(<GroceryBag slug={grocer.slug} check={checkBagAction} startWith={[]} showRecipes deliveryTime={{ line: "Today, 14:00 to 16:00", href: `/${grocer.slug}/checkout/slot` }} />);
    expect(screen.getByText("Delivery time")).toBeTruthy();
    expect(screen.getByText("Today, 14:00 to 16:00")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Change" }).getAttribute("href")).toBe(`/${grocer.slug}/checkout/slot`);
    cleanup();
    await show(bag());
    expect(screen.queryByText("Delivery time")).toBeNull();
  });

  it("GN-cart: rows, save for later, summary with Deliver and Collect", async () => {
    setBag(grocer.slug, [{ productId: berries, size: "", qty: 1 }, { productId: box, size: "", qty: 1 }]);
    await show(bag());
    expect(screen.getByText("Bag · 2 items")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1, name: "Your bag" })).toBeTruthy();
    expect(screen.getAllByTestId("bag-row")).toHaveLength(2);
    expect(screen.getByText("Fruit · 250 g · R180/kg")).toBeTruthy();
    expect(screen.getByText("Order summary")).toBeTruthy();
    expect(screen.getByRole("radio", { name: /Deliver/ }).getAttribute("aria-checked")).toBe("true");
    expect(screen.getByRole("radio", { name: /Collect, free/ }).getAttribute("href")).toBe(`/${grocer.slug}/checkout?way=collect`);
    expect(screen.getByText("R234")).toBeTruthy();
    expect(screen.getByText("R95")).toBeTruthy();
    expect(screen.getByText("R329")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Checkout/ }).getAttribute("href")).toBe(`/${grocer.slug}/checkout`);
    expect(screen.getByText("Secure payment on PayFast")).toBeTruthy();

    // More, fewer (the most is what's left), save for later, move back, remove.
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "One more Seasonal fruit box" })));
    await show(null);
    expect(readCart(grocer.slug).find((l) => l.productId === box)!.qty).toBe(2);
    expect((screen.getByRole("button", { name: "One more Seasonal fruit box" }) as HTMLButtonElement).disabled).toBe(true);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "One fewer Seasonal fruit box" })));
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Save Strawberries for later" })));
    await show(null);
    expect(screen.getByText("Saved for later · 1")).toBeTruthy();
    expect(readCart(grocer.slug).map((l) => l.productId)).toEqual([box]);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Move to bag" })));
    await show(null);
    expect(readCart(grocer.slug).map((l) => l.productId).sort()).toEqual([berries, box].sort());
    expect(screen.queryByText(/Saved for later/)).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Remove Strawberries" })));
    await show(null);
    expect(readCart(grocer.slug).map((l) => l.productId)).toEqual([box]);
  });

  it("GR-cart-free: delivery is free once the bag reaches the store's amount", async () => {
    setBag(grocer.slug, [{ productId: berries, size: "", qty: 1 }]);
    const check = async (s: string, l: unknown, v: unknown) => {
      const r = (await checkBagAction(s, l, v))!;
      return { ...r, freeFromCents: 4000, collectionOn: false };
    };
    await show(bag(check));
    expect(screen.getByText("Free")).toBeTruthy();
    expect(screen.getByText("Free on orders of R40 or more")).toBeTruthy();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(screen.getAllByText("R45")).toHaveLength(3);
  });

  it("GR-cart-soldout: the line leaves the total and says so", async () => {
    setBag(grocer.slug, [{ productId: rice, size: "", qty: 1 }, { productId: box, size: "", qty: 1 }]);
    await show(bag());
    expect(screen.getByText("Bag · 1 item to buy")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("info" + soldOutNotice("Long-grain rice (2 kg)"));
    expect(screen.getByText("Sold out")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Email me when it’s back" }).getAttribute("href")).toBe(`/${grocer.slug}/p/rice#restock`);
    expect(readCart(grocer.slug).map((l) => l.productId)).toEqual([box]);
    expect(screen.getByText("R284")).toBeTruthy();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Remove Long-grain rice (2 kg)" })));
    expect(screen.queryByTestId("bag-soldout")).toBeNull();
    expect(screen.getByText("Bag · 1 item")).toBeTruthy();
  });

  it("GR-cart-fewer: the line drops to what's left and says so", async () => {
    setBag(grocer.slug, [{ productId: berries, size: "", qty: 1 }, { productId: box, size: "", qty: 3 }]);
    await show(bag());
    expect(screen.getByText("Bag · 3 items")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("info" + "Only 2 seasonal fruit boxes are left, so we changed 3 to 2. Your total is updated.");
    expect(screen.getByText("Only 2 left. You had 3.")).toBeTruthy();
    expect(screen.getByText("R378")).toBeTruthy();
    expect(screen.getByText("R518")).toBeTruthy();
    expect(readCart(grocer.slug).find((l) => l.productId === box)!.qty).toBe(2);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "One fewer Seasonal fruit box" })));
    await show(null);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("GR-cart-empty: words, links and chips", async () => {
    await show(bag());
    expect(screen.getByText("Bag · 0 items")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Your bag is empty" })).toBeTruthy();
    expect(screen.getByText("Nothing in here yet. Fresh fruit, veg and pantry basics are a tap away.")).toBeTruthy();
    expect(screen.getByRole("link", { name: /Shop all/ }).getAttribute("href")).toBe(`/${grocer.slug}/aisles`);
    expect(screen.getByRole("link", { name: "This week’s recipes" }).getAttribute("href")).toBe(`/${grocer.slug}/recipes`);
    expect(screen.getByText("Start with")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Fruit" }).getAttribute("href")).toBe("/x");
    expect(screen.getByText(/Saved something earlier\?/)).toBeTruthy();
    expect(screen.getByRole("link", { name: "Open your wishlist" }).getAttribute("href")).toBe(`/${grocer.slug}/wishlist`);
  });

  it("an empty bag with nothing to start with, no recipes, and a saved item", async () => {
    await show(<GroceryBag slug={grocer.slug} check={checkBagAction} startWith={[]} showRecipes={false} />);
    expect(screen.queryByText("Start with")).toBeNull();
    expect(screen.queryByText("This week’s recipes")).toBeNull();
    cleanup();
    writeSaved(grocer.slug, [{ productId: rice, size: "" }]);
    await show(bag());
    expect(screen.getByText("Saved for later · 1")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Move to bag" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByText("Order summary")).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Remove Long-grain rice (2 kg) from saved for later" })));
    await show(null);
    expect(readSaved(grocer.slug)).toEqual([]);
  });

  it("keeps only its heading while the check gives no answer", async () => {
    setBag(grocer.slug, [{ productId: berries, size: "", qty: 1 }]);
    await show(bag(async () => null));
    expect(screen.getByText("Bag")).toBeTruthy();
    expect(screen.queryByTestId("bag-row")).toBeNull();
    cleanup();
    await show(bag(async () => Promise.reject(new Error("offline"))));
    expect(screen.queryByTestId("bag-row")).toBeNull();
  });

  it("follows saved-for-later changes from another tab", async () => {
    setBag(grocer.slug, [{ productId: berries, size: "", qty: 1 }]);
    await show(bag());
    window.localStorage.setItem(savedKey(grocer.slug), JSON.stringify([{ productId: box, size: "" }]));
    await act(async () => window.dispatchEvent(new StorageEvent("storage", { key: savedKey(grocer.slug) })));
    await act(async () => window.dispatchEvent(new StorageEvent("storage", { key: "other" })));
    await act(async () => window.dispatchEvent(new CustomEvent("kgosi-saved-change", { detail: { slug: "other" } })));
    await show(null);
    expect(screen.getByText("Saved for later · 1")).toBeTruthy();
  });

  it("the cart page draws the bag for Grocery and the original cart for other stores", async () => {
    const g = await CartPage({ params: Promise.resolve({ store: grocer.slug }) });
    await show(g);
    expect(screen.getByText("Bag · 0 items")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Fruit" }).getAttribute("href")).toContain(`/${grocer.slug}/aisles/`);
    cleanup();
    const s = (await CartPage({ params: Promise.resolve({ store: street.slug }) })) as { type: unknown };
    expect(s.type).not.toBe(GroceryBag);
  });
});
