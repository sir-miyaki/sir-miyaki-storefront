// Public storefront pages at kgosi.shop/<slug>: home, product, cart, checkout,
// pay and order pages, plus the checkout server action. Rendered as the async
// server components they are, against the shared test database. Every row made
// here carries a random suffix and is removed in afterAll.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createHash, randomBytes } from "node:crypto";

// The checkout action reads the caller's address from the request headers.
const req = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => req.headers }));
// The original shop's drawer and product page use the app router to move on.
const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: nav.push, refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import { paramString, pfEncode, signFields, type Fetcher } from "@/lib/payfast";
import { handleItn } from "@/lib/shop/itn";
import { newReference } from "@/lib/shop/reference";
import StoreLayout, { generateMetadata as layoutMetadata } from "@/app/[store]/layout";
import StoreHome from "@/app/[store]/(home)/page";
import StoreShopPage from "@/app/[store]/shop/page";
import ProductPage, { generateMetadata as productMetadata } from "@/app/[store]/p/[product]/page";
import CartPage from "@/app/[store]/cart/page";
import CheckoutPage from "@/app/[store]/checkout/page";
import { checkoutAction } from "@/app/[store]/checkout/actions";
import OrderPage from "@/app/[store]/order/[ref]/page";
import PayPage from "@/app/[store]/pay/[ref]/page";
import ProductGuard from "@/app/[store]/p/[product]/layout";
import OrderGuard from "@/app/[store]/order/[ref]/layout";
import PayGuard from "@/app/[store]/pay/[ref]/layout";
import RouteError from "@/app/error";
import RouteLoading from "@/app/_components/RouteLoading";

const SUFFIX = randomBytes(4).toString("hex");
const ENV_KEYS = [
  "PAYFAST_MODE",
  "PAYFAST_MERCHANT_ID",
  "PAYFAST_MERCHANT_KEY",
  "PAYFAST_PASSPHRASE",
  "BETTER_AUTH_URL",
  "RATE_LIMIT",
] as const;
const savedEnv: Record<string, string | undefined> = {};
const storeIds: string[] = [];
const refs: string[] = [];

// Obviously fake PayFast details for the test store's own account.
const OWN = { id: "test-merchant-1", key: "test-key-1", pass: "test-pass-1" };
const BASE = "https://shop.example.test";

const valid: Fetcher = async () => ({ ok: true, text: async () => "VALID" });
const invalid: Fetcher = async () => ({ ok: true, text: async () => "INVALID" });

type Row = { id: string; slug: string; name: string };
let shop: Row; // open, own PayFast account, products
let bare: Row; // open, no plan (takes no orders), no products, no tagline
let held: Row; // on hold
let demo: Row; // demo store paying into Kgosi's sandbox account
let tee: { id: string; slug: string };
let hat: { id: string; slug: string };
let mug: { id: string; slug: string };
let gone: { id: string; slug: string };
let empty: { id: string; slug: string };

async function makeStore(tag: string, data: Record<string, unknown> = {}, sub: Record<string, unknown> | null = {}) {
  const store = await prisma.store.create({
    data: {
      slug: `sp-${tag}-${SUFFIX}`,
      name: `Pages ${tag} ${SUFFIX}`,
      ...data,
      ...(sub ? { subscription: { create: { plan: "starter", status: "active", amountCents: 57500, ...sub } } } : {}),
    },
  });
  storeIds.push(store.id);
  return store;
}

async function makeOrder(storeId: string, status: string, over: Record<string, unknown> = {}) {
  const reference = newReference();
  refs.push(reference);
  return prisma.storeOrder.create({
    data: {
      reference,
      storeId,
      status,
      email: `shopper-${SUFFIX}@example.test`,
      name: "Thandi Mokoena",
      phone: "0820000000",
      address: `7 Private Lane ${SUFFIX}`,
      subtotalCents: 25000,
      deliveryCents: 4000,
      totalCents: 29000,
      lines: { create: [{ productId: hat.id, name: "Hat", unitCents: 12500, qty: 2 }] },
      ...over,
    },
  });
}

/** Signs a PayFast notice with the store's passphrase, like PayFast does. */
function signedNotice(reference: string, amount: string): Array<[string, string]> {
  const pairs: Array<[string, string]> = [
    ["m_payment_id", `o_${reference}`],
    ["pf_payment_id", "1000001"],
    ["payment_status", "COMPLETE"],
    ["amount_gross", amount],
    ["merchant_id", OWN.id],
  ];
  const sig = createHash("md5").update(`${paramString(pairs)}&passphrase=${pfEncode(OWN.pass)}`).digest("hex");
  return [...pairs, ["signature", sig]];
}

/** The digest Next puts on notFound()/redirect() errors. */
async function nextError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}

/** Renders whatever a server component returned, letting effects run. */
async function show(node: ReactNode) {
  let out!: ReturnType<typeof render>;
  await act(async () => {
    out = render(<>{node}</>);
  });
  return out;
}

const p = (store: string) => ({ params: Promise.resolve({ store }) });
const pr = (store: string, ref: string) => ({ params: Promise.resolve({ store, ref }) });
const pp = (store: string, product: string) => ({ params: Promise.resolve({ store, product }) });
const putCart = (slug: string, lines: unknown) => window.localStorage.setItem(`kgosi-cart:${slug}`, JSON.stringify(lines));

/** A store page as shoppers get it: inside the store's layout (header, cart, footer). */
async function inStore(slug: string, page: Promise<ReactNode> | ReactNode) {
  const child = await page;
  return show(await StoreLayout({ children: child, ...p(slug) }));
}

beforeAll(async () => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
  process.env.PAYFAST_MODE = "sandbox";
  process.env.PAYFAST_MERCHANT_ID = "test-platform-1";
  process.env.PAYFAST_MERCHANT_KEY = "test-platform-key-1";
  process.env.PAYFAST_PASSPHRASE = "test-platform-pass-1";
  process.env.BETTER_AUTH_URL = BASE;
  delete process.env.RATE_LIMIT;

  shop = await makeStore("shop", {
    tagline: "Hats for every head",
    about: "Made in Soweto.",
    whatsapp: "082 123 4567",
    deliveryCents: 4000,
    payfastMerchantId: OWN.id,
    payfastMerchantKey: OWN.key,
    payfastPassphrase: encryptSecret(OWN.pass),
  });
  bare = await makeStore("bare", {}, null);
  held = await makeStore("held", { status: "on_hold" });
  demo = await makeStore("demo", { isDemo: true, usePlatformSandbox: true }, { complimentary: true });

  hat = await prisma.storeProduct.create({
    data: { storeId: shop.id, slug: "hat", name: "Hat", description: "A warm hat.", priceCents: 12500, compareAtCents: 15000, stock: 3 },
  });
  mug = await prisma.storeProduct.create({ data: { storeId: shop.id, slug: "mug", name: "Mug", priceCents: 9000, stock: 40, sortOrder: 1 } });
  empty = await prisma.storeProduct.create({ data: { storeId: shop.id, slug: "empty", name: "Empty", priceCents: 100, stock: 0, sortOrder: 2 } });
  tee = await prisma.storeProduct.create({
    data: {
      storeId: shop.id,
      slug: "tee",
      name: "Tee",
      category: "Tops",
      tag: "New",
      priceCents: 30000,
      stock: 3,
      sortOrder: 3,
      imageUrl: "https://img.example.test/tee.jpg",
      hoverImageUrl: "https://img.example.test/tee-back.jpg",
      galleryUrls: ["https://img.example.test/tee-side.jpg"],
      sizes: { create: [{ label: "S", stock: 0, sortOrder: 0 }, { label: "M", stock: 3, sortOrder: 1 }] },
    },
  });
  gone = await prisma.storeProduct.create({
    data: { storeId: shop.id, slug: "gone", name: "Retired item", priceCents: 100, stock: 9, active: false },
  });
  await prisma.storeProduct.create({ data: { storeId: held.id, slug: "hat", name: "Held hat", priceCents: 100, stock: 9 } });
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.paymentEvent.deleteMany({ where: { refId: { in: refs } } });
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  // Orders, lines, products and plans go with their store (cascade).
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

describe("store layout", () => {
  it("titles pages with the store name and its tagline", async () => {
    expect(await layoutMetadata(p(shop.slug))).toEqual({
      title: { default: shop.name, template: `%s | ${shop.name}` },
      description: "Hats for every head",
    });
    // No tagline: a plain description instead.
    expect((await layoutMetadata(p(bare.slug))).description).toBe(`Shop ${bare.name}.`);
    expect(await layoutMetadata(p(`nope-${SUFFIX}`))).toEqual({});
  });

  it("frames an open store in the original shop's header, announcement and footer", async () => {
    await show(await StoreLayout({ children: <p>inside</p>, ...p(shop.slug) }));
    expect(screen.getByText("inside")).toBeInTheDocument();
    // One announcement line: delivery, no demo note for a real store.
    expect(screen.getByText("Delivery R40")).toBeInTheDocument();
    expect(screen.queryByText(/Demo store · PayFast test mode|Kgosi demo store/)).toBeNull();
    // The store's name sits in the mark's slot, linking home.
    expect(screen.getByRole("link", { name: `${shop.name} home` })).toHaveAttribute("href", `/${shop.slug}`);
    expect(screen.getByRole("link", { name: "Shop" })).toHaveAttribute("href", `/${shop.slug}/shop`);
    // The original header's search (the store's own search box) and wishlist;
    // no account icon, since shoppers have no accounts.
    expect(screen.getAllByRole("link", { name: "Search" })[0]).toHaveAttribute("href", `/${shop.slug}/shop#search`);
    expect(screen.getAllByRole("link", { name: "Wishlist" })[0]).toHaveAttribute("href", `/${shop.slug}/wishlist`);
    expect(screen.queryByRole("link", { name: "Account" })).toBeNull();
    // The cart opens the original drawer.
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Cart" }));
    });
    expect(screen.getByRole("dialog", { name: "Your bag" })).toBeInTheDocument();
    // The footer: the original Shop / Help / Brand columns with the store's
    // own links (its WhatsApp), and Kgosi's privacy notice and terms.
    expect(screen.getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", "https://wa.me/27821234567");
    for (const [name, href] of [["POPIA", "/privacy#popia"], ["Terms", "/terms"], ["Privacy", "/privacy"]]) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
    }
    // The page sits in the original app shell, so the footer stays at the bottom.
    expect(screen.getByText("inside").closest(".sm-app__main")?.parentElement).toHaveClass("sm-app");
  });

  it("merges the demo note into the announcement for a demo store", async () => {
    await show(await StoreLayout({ children: <p>inside</p>, ...p(demo.slug) }));
    // An older demo store keeps the bar its approved pictures show.
    expect(screen.getByText(/Kgosi demo store · Orders use PayFast's test mode and nothing is charged/)).toBeInTheDocument();
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("shows a store on hold as taking a break, without its pages or cart", async () => {
    await show(await StoreLayout({ children: <p>inside</p>, ...p(held.slug) }));
    expect(screen.getByRole("heading", { name: "This store is taking a break" })).toBeInTheDocument();
    expect(screen.getByText(`${held.name} isn't taking orders right now. Please check back soon.`)).toBeInTheDocument();
    expect(screen.queryByText("inside")).toBeNull();
    expect(screen.queryByRole("button", { name: "Cart" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Cart" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Shop" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Shop all" })).toBeNull();
  });

  it("is a 404 for an unknown or reserved address", async () => {
    expect(await nextError(StoreLayout({ children: null, ...p(`nope-${SUFFIX}`) }))).toMatch(/404/);
    expect(await nextError(StoreLayout({ children: null, ...p("dashboard") }))).toMatch(/404/);
  });
});

describe("store home", () => {
  it("shows the hero, the about text and active products in order, never inactive ones", async () => {
    await inStore(shop.slug, StoreHome(p(shop.slug)));
    // The tagline is the hero's title; the store name is not repeated there.
    expect(screen.getByRole("heading", { level: 1, name: "Hats for every head" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 1, name: shop.name })).toBeNull();
    expect(screen.getByText("Made in Soweto.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Shop the collection/ })).toHaveAttribute("href", `/${shop.slug}/shop`);
    const main = document.querySelector("main")!;
    const text = main.textContent ?? "";
    expect(text.indexOf("Hat")).toBeLessThan(text.indexOf("Mug"));
    expect(text).toContain("Tee");
    expect(text).not.toContain("Retired item");
    // Product cards link to the store's own product pages.
    expect([...main.querySelectorAll("a")].some((a) => a.getAttribute("href") === `/${shop.slug}/p/tee`)).toBe(true);
  });

  it("says new pieces are coming when there are none", async () => {
    await inStore(bare.slug, StoreHome(p(bare.slug)));
    expect(screen.getByRole("heading", { level: 1, name: "The collection" })).toBeInTheDocument();
    expect(screen.getAllByText(/New pieces are on the way/).length).toBeGreaterThan(0);
  });

  it("shows the demo streetwear store", async () => {
    await inStore("kgosi-demo-streetwear", StoreHome(p("kgosi-demo-streetwear")));
    expect(screen.getAllByText("Grid Beanie").length).toBeGreaterThan(0);
    expect(screen.getAllByText("R390").length).toBeGreaterThan(0);
  });

  it("leaves a store on hold to the layout, and 404s an unknown store", async () => {
    expect(await StoreHome(p(held.slug))).toBeNull();
    expect(await nextError(StoreHome(p(`nope-${SUFFIX}`)))).toMatch(/404/);
  });
});

describe("store shop page", () => {
  it("lists the store's products in the original collection design", async () => {
    window.history.replaceState(null, "", `/${shop.slug}/shop?q=tee`);
    try {
      await inStore(shop.slug, StoreShopPage(p(shop.slug)));
      expect(screen.getByText("Shop all — 4 pieces")).toBeInTheDocument();
      expect(screen.getByRole("searchbox", { name: "Search products" })).toHaveValue("tee");
      const main = document.querySelector("main")!;
      expect(main.textContent).toContain("Tee");
      expect(main.textContent).not.toContain("Mug");
    } finally {
      window.history.replaceState(null, "", "/");
    }
  });

  it("says new pieces are coming for an empty store, and leaves a store on hold to the layout", async () => {
    await inStore(bare.slug, StoreShopPage(p(bare.slug)));
    expect(screen.getByText("New pieces are on the way")).toBeInTheDocument();
    expect(await StoreShopPage(p(held.slug))).toBeNull();
    expect(await nextError(StoreShopPage(p(`nope-${SUFFIX}`)))).toMatch(/404/);
  });
});

describe("product page", () => {
  it("shows price, sale, the store's own rows and share links with the encoded product address", async () => {
    expect(await productMetadata(pp(shop.slug, "hat"))).toEqual({ title: "Hat" });
    await inStore(shop.slug, ProductPage(pp(shop.slug, "hat")));
    expect(screen.getByRole("heading", { level: 1, name: "Hat" })).toBeInTheDocument();
    expect(screen.getAllByText("Sale").length).toBeGreaterThan(0);
    expect(screen.getAllByText("R125").length).toBeGreaterThan(0);
    expect(screen.getByText("A warm hat.")).toBeInTheDocument();
    expect(screen.getByText("Delivery is R40 on every order.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to shop/ })).toHaveAttribute("href", `/${shop.slug}/shop`);

    const url = `${BASE}/${shop.slug}/p/hat`;
    const share = screen
      .getAllByRole("link", { name: "WhatsApp" })
      .find((a) => a.getAttribute("href")!.startsWith("https://wa.me/?text="));
    expect(share).toHaveAttribute("href", `https://wa.me/?text=${encodeURIComponent(`Hat ${url}`)}`);
    expect(screen.getAllByRole("link", { name: "Facebook" })[0]).toHaveAttribute(
      "href",
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    );
    // The store's WhatsApp number becomes an "ask" link.
    expect(screen.getByRole("link", { name: "Ask on WhatsApp" }).getAttribute("href")).toMatch(/^https:\/\/wa\.me\/27821234567\?text=/);
  });

  it("adds a product without sizes to the browser cart and opens the bag", async () => {
    await inStore(shop.slug, ProductPage(pp(shop.slug, "mug")));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Add to bag/i }));
    });
    expect(JSON.parse(window.localStorage.getItem(`kgosi-cart:${shop.slug}`)!)).toEqual([{ productId: mug.id, size: "", qty: 1 }]);
    expect(screen.getByRole("dialog", { name: "Your bag" })).toBeInTheDocument();
  });

  it("asks for a size, offers only sizes in stock, and keeps the size in the cart", async () => {
    await inStore(shop.slug, ProductPage(pp(shop.slug, "tee")));
    expect(screen.getAllByText("New").length).toBeGreaterThan(0);
    // Main, second and more photos make the gallery.
    expect(screen.getByRole("button", { name: "View image 3" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "S" })).toBeDisabled();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "M" }));
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Add to bag/i }));
    });
    expect(JSON.parse(window.localStorage.getItem(`kgosi-cart:${shop.slug}`)!)).toEqual([{ productId: tee.id, size: "M", qty: 1 }]);
  });

  it("shows a sold out product as sold out", async () => {
    await inStore(shop.slug, ProductPage(pp(shop.slug, "empty")));
    expect(screen.getAllByText(/Sold out/i).length).toBeGreaterThan(0);
  });

  it("is a 404 for inactive, unknown, malformed or another store's products", async () => {
    for (const [store, product] of [
      [shop.slug, "gone"],
      [shop.slug, "nothing-here"],
      [shop.slug, "%E0%A4%A"],
      [bare.slug, "hat"],
      [`nope-${SUFFIX}`, "hat"],
    ]) {
      expect(await nextError(ProductPage(pp(store, product))), `${store}/${product}`).toMatch(/404/);
      expect(await productMetadata(pp(store, product))).toEqual({});
      // The check ahead of the loading outline answers 404 for the same ones,
      // so the status is a real 404 and not a 200 with a "not found" page.
      expect(await nextError(ProductGuard({ children: null, ...pp(store, product) })), `guard ${store}/${product}`).toMatch(/404/);
    }
    expect(await ProductGuard({ children: "page", ...pp(shop.slug, "hat") })).toBe("page");
  });

  it("leaves a store on hold to the layout", async () => {
    expect(await ProductPage(pp(held.slug, "hat"))).toBeNull();
    expect(await ProductGuard({ children: "page", ...pp(held.slug, "nothing-here") })).toBe("page");
    expect(await productMetadata(pp(held.slug, "hat"))).toEqual({});
  });
});

describe("cart page", () => {
  it("prices the cart from the store's products, with sizes, and goes to the store's checkout", async () => {
    nav.push.mockClear();
    putCart(shop.slug, [
      { productId: mug.id, qty: 2 },
      { productId: tee.id, size: "M", qty: 1, priceCents: 1 },
    ]);
    await inStore(shop.slug, CartPage(p(shop.slug)));
    expect(screen.getByRole("heading", { level: 1, name: "Your bag" })).toBeInTheDocument();
    expect(screen.getAllByText("R180").length).toBeGreaterThan(0);
    expect(screen.getAllByText("R520").length).toBeGreaterThan(0); // R180 + R300 + R40 delivery
    expect(screen.getAllByText(/Size M/).length).toBeGreaterThan(0);
    fireEvent.click(screen.getAllByRole("button", { name: /Checkout/i })[0]);
    expect(nav.push).toHaveBeenCalledWith(`/${shop.slug}/checkout`);
  });

  it("drops ids the store doesn't sell", async () => {
    putCart(bare.slug, [{ productId: hat.id, qty: 1 }]);
    await inStore(bare.slug, CartPage(p(bare.slug)));
    expect(screen.getByRole("heading", { level: 1, name: "Your bag is empty" })).toBeInTheDocument();
  });

  it("leaves a store on hold to the layout, and 404s an unknown store", async () => {
    expect(await CartPage(p(held.slug))).toBeNull();
    expect(await nextError(CartPage(p(`nope-${SUFFIX}`)))).toMatch(/404/);
  });
});

describe("checkout page", () => {
  it("tells shoppers a store without a plan isn't taking orders", async () => {
    await inStore(bare.slug, CheckoutPage(p(bare.slug)));
    expect(screen.getByRole("heading", { name: "This store isn't taking orders yet" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to the store/ })).toHaveAttribute("href", `/${bare.slug}`);
    cleanup();
    // With PayFast off, even an open store can't take orders.
    process.env.PAYFAST_MODE = "off";
    try {
      await inStore(shop.slug, CheckoutPage(p(shop.slug)));
      expect(screen.getByRole("heading", { name: "This store isn't taking orders yet" })).toBeInTheDocument();
    } finally {
      process.env.PAYFAST_MODE = "sandbox";
    }
  });

  it("walks the original checkout steps and sends only ids, sizes and quantities", async () => {
    putCart(shop.slug, [{ productId: hat.id, qty: 1 }]);
    const { container } = await inStore(shop.slug, CheckoutPage(p(shop.slug)));
    expect(screen.getByRole("heading", { level: 1, name: "Checkout" })).toBeInTheDocument();
    expect(screen.getAllByText("R165").length).toBeGreaterThan(0); // R125 + R40 delivery
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: `walk-${SUFFIX}@example.test` } });
    fireEvent.click(screen.getByRole("button", { name: /Continue to delivery/ }));
    for (const [label, value] of [
      ["Full name", " "],
      ["Street address", "1 Test Road"],
      ["City", "Durban"],
      ["Postal code", "4001"],
    ]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    // The name is blank: the step says so and stays open.
    fireEvent.click(screen.getByRole("button", { name: /Continue to payment/ }));
    // The error sits inside the field's label, as in the original checkout.
    expect(screen.getByLabelText(/^Full name/)).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText(/^Full name/)).toHaveAttribute("aria-describedby", "co-name-error");
    fireEvent.change(screen.getByLabelText(/^Full name/), { target: { value: "Thandi Mokoena" } });
    fireEvent.click(screen.getByRole("button", { name: /Continue to payment/ }));
    // No card fields: payment happens on PayFast's page.
    expect(container.querySelector('input[name*="card" i]')).toBeNull();
    const placed = container.querySelector('input[name="lines"]') as HTMLInputElement;
    expect(JSON.parse(placed.value)).toEqual([{ productId: hat.id, size: "", qty: 1 }]);
    expect((container.querySelector('input[name="address"]') as HTMLInputElement).value).toBe("1 Test Road, Durban, 4001");
    expect(screen.getByRole("button", { name: /Pay R165/ })).toBeEnabled();
  });

  it("leaves a store on hold to the layout, and 404s an unknown store", async () => {
    expect(await CheckoutPage(p(held.slug))).toBeNull();
    expect(await nextError(CheckoutPage(p(`nope-${SUFFIX}`)))).toMatch(/404/);
  });
});

describe("checkout action", () => {
  const form = (fields: Record<string, string>) => {
    const fd = new FormData();
    for (const [k, v] of Object.entries(fields)) fd.set(k, v);
    return fd;
  };
  const good = () =>
    form({
      name: "Thandi Mokoena",
      email: `buyer-${SUFFIX}@example.test`,
      phone: "082 000 0000",
      address: "1 Test Road",
      lines: JSON.stringify([{ productId: hat.id, qty: 1, priceCents: 1 }]),
    });

  it("returns field errors for bad details and an empty cart", async () => {
    const res = await checkoutAction(shop.slug, {}, form({ email: "x" }));
    expect(res.error).toBeTruthy();
    expect(res.fieldErrors).toMatchObject({ name: "Please add your name.", email: "Please check your email address." });
  });

  it("places the order at the database's price and sends the shopper to pay", async () => {
    const digest = await nextError(checkoutAction(shop.slug, {}, good()));
    const ref = digest.match(/\/pay\/(KG-[A-Z0-9]{10})/)?.[1];
    expect(digest).toContain(`NEXT_REDIRECT`);
    expect(digest).toContain(`/${shop.slug}/pay/`);
    expect(ref).toBeTruthy();
    refs.push(ref!);
    const order = await prisma.storeOrder.findUniqueOrThrow({ where: { reference: ref! } });
    expect(order).toMatchObject({ storeId: shop.id, status: "pending_payment", totalCents: 12500 + 4000 });
  });

  it("orders a size the store has, and refuses one it doesn't", async () => {
    const sized = (lines: unknown) =>
      form({ name: "Thandi Mokoena", email: `size-${SUFFIX}@example.test`, address: "1 Test Road", lines: JSON.stringify(lines) });
    const missing = await checkoutAction(shop.slug, {}, sized([{ productId: tee.id, qty: 1 }]));
    expect(missing.error).toBeTruthy();
    const soldOut = await checkoutAction(shop.slug, {}, sized([{ productId: tee.id, size: "S", qty: 1 }]));
    expect(soldOut.error).toBeTruthy();
    const digest = await nextError(checkoutAction(shop.slug, {}, sized([{ productId: tee.id, size: "M", qty: 2 }])));
    const ref = digest.match(/\/pay\/(KG-[A-Z0-9]{10})/)![1];
    refs.push(ref);
    const order = await prisma.storeOrder.findUniqueOrThrow({ where: { reference: ref }, include: { lines: true } });
    expect(order.lines).toMatchObject([{ productId: tee.id, size: "M", qty: 2, unitCents: 30000 }]);
  });

  it("slows down many orders from one address to one store", async () => {
    process.env.RATE_LIMIT = "on";
    try {
      req.headers = new Headers({ "x-real-ip": `198.51.100.${Math.floor(Math.random() * 200)}-${SUFFIX}` });
      // Twenty tries per store are fine (these fail validation, so no orders).
      for (let i = 0; i < 20; i++) {
        const r = await checkoutAction(shop.slug, {}, form({}));
        expect(r.error).not.toMatch(/Too many/);
      }
      const blocked = await checkoutAction(shop.slug, {}, good());
      expect(blocked).toEqual({ error: "Too many orders from here just now. Please wait a few minutes and try again." });
    } finally {
      delete process.env.RATE_LIMIT;
      req.headers = new Headers();
    }
  });

  it("slows down many orders from one address across stores", async () => {
    process.env.RATE_LIMIT = "on";
    try {
      req.headers = new Headers({ "x-forwarded-for": `203.0.113.9, 192.0.2.${SUFFIX}` });
      for (let i = 0; i < 60; i++) {
        const r = await checkoutAction(`nope-${i}-${SUFFIX}`, {}, form({}));
        expect(r.error).toBe("We couldn't find this store.");
      }
      expect((await checkoutAction(shop.slug, {}, good())).error).toMatch(/^Too many orders from here/);
    } finally {
      delete process.env.RATE_LIMIT;
      req.headers = new Headers();
    }
  });
});

describe("order page", () => {
  it("shows a pending order as waiting for PayFast, never the shopper's email or address", async () => {
    const order = await makeOrder(shop.id, "pending_payment");
    const { container } = await show(await OrderPage(pr(shop.slug, order.reference)));
    expect(screen.getByRole("heading", { name: "Waiting for PayFast" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Refresh" })).toHaveAttribute("href", `/${shop.slug}/order/${order.reference}`);
    expect(screen.getByRole("link", { name: /Pay now/ })).toHaveAttribute("href", `/${shop.slug}/pay/${order.reference}`);
    expect(screen.getByRole("complementary", { name: "Order summary" })).toHaveTextContent(`Order ${order.reference}`);
    expect(screen.getByText("Hat × 2")).toBeInTheDocument();
    const html = container.innerHTML;
    expect(html).not.toContain(`shopper-${SUFFIX}`);
    expect(html).not.toContain("7 Private Lane");
    expect(html).not.toContain("0820000000");
  });

  it("shows each line's size", async () => {
    const order = await makeOrder(shop.id, "pending_payment", {
      lines: { create: [{ productId: tee.id, name: "Tee", size: "M", unitCents: 30000, qty: 1 }] },
    });
    await show(await OrderPage(pr(shop.slug, order.reference)));
    expect(screen.getByText("Size M")).toBeInTheDocument();
  });

  it("a paid or fulfilled order says thank you and empties the cart", async () => {
    for (const status of ["paid", "fulfilled"]) {
      putCart(shop.slug, [{ productId: hat.id, qty: 1 }]);
      const order = await makeOrder(shop.id, status);
      const { container } = await show(await OrderPage(pr(shop.slug, order.reference)));
      expect(screen.getByRole("heading", { name: "Thank you." })).toBeInTheDocument();
      expect(screen.getByText(new RegExp(`Keep your reference: ${order.reference}`))).toBeInTheDocument();
      expect(window.localStorage.getItem(`kgosi-cart:${shop.slug}`)).toBeNull();
      expect(container.innerHTML).not.toContain("7 Private Lane");
      cleanup();
    }
  });

  it("explains a failed and a cancelled order", async () => {
    const failed = await makeOrder(shop.id, "failed", { deliveryCents: 0, totalCents: 25000 });
    await show(await OrderPage(pr(shop.slug, failed.reference)));
    expect(screen.getByRole("heading", { name: "The payment didn't go through" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to your bag/ })).toHaveAttribute("href", `/${shop.slug}/cart`);
    expect(screen.getByText("Free")).toBeInTheDocument();
    cleanup();
    const cancelled = await makeOrder(shop.id, "cancelled");
    await show(await OrderPage(pr(shop.slug, cancelled.reference)));
    expect(screen.getByRole("heading", { name: "This order was cancelled" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to the store/ })).toHaveAttribute("href", `/${shop.slug}`);
  });

  it("is a 404 for guessed, malformed or another store's references", async () => {
    const theirs = await makeOrder(demo.id, "paid");
    for (const ref of ["KG-ZZZZZZZZZZ", "KG-123", "nonsense", "%E0%A4%A", theirs.reference]) {
      expect(await nextError(OrderPage(pr(shop.slug, ref))), ref).toMatch(/404/);
      // The checks ahead of the order and pay pages' loading outlines answer
      // 404 for the same ones, so the status is a real 404.
      for (const Guard of [OrderGuard, PayGuard]) {
        expect(await nextError(Guard({ children: null, ...pr(shop.slug, ref) })), `guard ${ref}`).toMatch(/404/);
      }
    }
    expect(await nextError(OrderPage(pr(`nope-${SUFFIX}`, theirs.reference)))).toMatch(/404/);
    for (const Guard of [OrderGuard, PayGuard]) {
      expect(await nextError(Guard({ children: null, ...pr(`nope-${SUFFIX}`, theirs.reference) }))).toMatch(/404/);
      // The right store finds it, and a store on hold is left to the layout.
      expect(await Guard({ children: "page", ...pr(demo.slug, theirs.reference) })).toBe("page");
      expect(await Guard({ children: "page", ...pr(held.slug, "KG-ZZZZZZZZZZ") })).toBe("page");
    }
    // The right store finds it.
    expect(await OrderPage(pr(demo.slug, theirs.reference))).not.toBeNull();
  });

  it("leaves a store on hold to the layout", async () => {
    expect(await OrderPage(pr(held.slug, "KG-ZZZZZZZZZZ"))).toBeNull();
  });
});

describe("pay page", () => {
  it("builds a signed PayFast sandbox form with no card fields, and sends the shopper on once", async () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});
    const order = await makeOrder(shop.id, "pending_payment");
    const { container } = await show(await PayPage(pr(shop.slug, order.reference)));

    const formEl = container.querySelector("form#payfast-form") as HTMLFormElement;
    expect(formEl.getAttribute("action")).toBe("https://sandbox.payfast.co.za/eng/process");
    expect(formEl.getAttribute("method")).toBe("post");
    const inputs = [...formEl.querySelectorAll("input")];
    // Every field is hidden: no card number, expiry or CVV is ever asked for here.
    expect(inputs.every((i) => i.type === "hidden")).toBe(true);
    const fields = inputs.map((i) => [i.name, i.value] as [string, string]);
    const names = fields.map(([n]) => n);
    expect(names.some((n) => /card|cvv|cvc|expiry/i.test(n))).toBe(false);
    const get = (k: string) => fields.find(([n]) => n === k)?.[1];
    expect(get("merchant_id")).toBe(OWN.id);
    expect(get("amount")).toBe("290.00");
    expect(get("m_payment_id")).toBe(`o_${order.reference}`);
    expect(get("return_url")).toBe(`${BASE}/${shop.slug}/order/${order.reference}`);
    expect(get("cancel_url")).toBe(`${BASE}/${shop.slug}/cart`);
    expect(get("notify_url")).toBe(`${BASE}/api/payfast/itn`);
    expect(get("name_first")).toBe("Thandi");
    expect(get("item_name")).toBe(`Order ${order.reference} at ${shop.name}`);
    // The signature covers every other field, with the store's passphrase.
    expect(get("signature")).toMatch(/^[a-f0-9]{32}$/);
    expect(get("signature")).toBe(signFields(fields.slice(0, -1), OWN.pass));
    expect(names.at(-1)).toBe("signature");

    // The address and phone never reach the page.
    expect(container.innerHTML).not.toContain("7 Private Lane");
    expect(container.innerHTML).not.toContain("0820000000");
    expect(screen.queryByText(/Demo store/)).toBeNull();

    // Sent to PayFast once; coming back to the page doesn't send again.
    expect(submit).toHaveBeenCalledTimes(1);
    cleanup();
    await show(await PayPage(pr(shop.slug, order.reference)));
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("marks a demo store's payment as test mode, paid into Kgosi's sandbox account", async () => {
    vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});
    const order = await makeOrder(demo.id, "pending_payment");
    const { container } = await show(await PayPage(pr(demo.slug, order.reference)));
    expect(screen.getByText(/Demo store: PayFast's test mode, nothing is charged\./)).toBeInTheDocument();
    expect((container.querySelector('input[name="merchant_id"]') as HTMLInputElement).value).toBe("test-platform-1");
  });

  it("says payments are off when the store can't take them", async () => {
    const order = await makeOrder(bare.id, "pending_payment");
    const { container } = await show(await PayPage(pr(bare.slug, order.reference)));
    expect(screen.getByRole("heading", { name: "Payments are paused" })).toBeInTheDocument();
    expect(container.querySelector("form")).toBeNull();
    cleanup();

    process.env.PAYFAST_MODE = "off";
    try {
      const own = await makeOrder(shop.id, "pending_payment");
      await show(await PayPage(pr(shop.slug, own.reference)));
      expect(screen.getByRole("heading", { name: "Payments are paused" })).toBeInTheDocument();
    } finally {
      process.env.PAYFAST_MODE = "sandbox";
    }
  });

  it("sends a settled order to its order page", async () => {
    const order = await makeOrder(shop.id, "paid");
    const digest = await nextError(PayPage(pr(shop.slug, order.reference)));
    expect(digest).toContain("NEXT_REDIRECT");
    expect(digest).toContain(`/${shop.slug}/order/${order.reference}`);
  });

  it("is a 404 for guessed references and unknown stores, and leaves a store on hold to the layout", async () => {
    expect(await nextError(PayPage(pr(shop.slug, "KG-ZZZZZZZZZZ")))).toMatch(/404/);
    expect(await nextError(PayPage(pr(`nope-${SUFFIX}`, "KG-ZZZZZZZZZZ")))).toMatch(/404/);
    expect(await PayPage(pr(held.slug, "KG-ZZZZZZZZZZ"))).toBeNull();
  });
});

describe("paying end to end", () => {
  it("an order is paid only after a verified PayFast notice", async () => {
    vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});
    const fd = new FormData();
    fd.set("name", "Sipho Dlamini");
    fd.set("email", `e2e-${SUFFIX}@example.test`);
    fd.set("address", "2 Test Road");
    fd.set("lines", JSON.stringify([{ productId: mug.id, qty: 2 }]));
    const digest = await nextError(checkoutAction(shop.slug, {}, fd));
    const ref = digest.match(/\/pay\/(KG-[A-Z0-9]{10})/)![1];
    refs.push(ref);

    // Coming back from PayFast before the notice: still waiting.
    await show(await OrderPage(pr(shop.slug, ref)));
    expect(screen.getByRole("heading", { name: /Waiting for PayFast/ })).toBeInTheDocument();
    cleanup();

    // A notice PayFast doesn't confirm, and one for the wrong amount, change nothing.
    expect(await handleItn(signedNotice(ref, "220.00"), { fetcher: invalid })).toMatchObject({ valid: false });
    expect(await handleItn(signedNotice(ref, "1.00"), { fetcher: valid })).toMatchObject({ valid: false });
    await show(await OrderPage(pr(shop.slug, ref)));
    expect(screen.getByRole("heading", { name: /Waiting for PayFast/ })).toBeInTheDocument();
    cleanup();

    // The verified notice marks it paid.
    expect(await handleItn(signedNotice(ref, "220.00"), { fetcher: valid })).toMatchObject({ valid: true, applied: "order_paid" });
    await show(await OrderPage(pr(shop.slug, ref)));
    expect(screen.getByRole("heading", { name: "Thank you." })).toBeInTheDocument();
    // The pay page now just points back to the order.
    expect(await nextError(PayPage(pr(shop.slug, ref)))).toContain(`/order/${ref}`);
  });
});

describe("app error and loading", () => {
  it("logs the error and offers a retry", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const reset = vi.fn();
    const err = Object.assign(new Error("db down"), { digest: "abc" });
    await show(<RouteError error={err} reset={reset} />);
    expect(screen.getByRole("heading", { name: "We hit a snag" })).toBeInTheDocument();
    expect(screen.queryByText("db down")).toBeNull();
    expect(log).toHaveBeenCalledWith(err);
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("shows a loading note", async () => {
    await show(<RouteLoading />);
    expect(screen.getByText("Loading…")).toBeInTheDocument();
  });
});
