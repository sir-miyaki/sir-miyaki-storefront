// The Grocery store's product page (GA-product, GR-product-soldout,
// GR-product-notify, GR-product-saved), the back-in-stock asks and their one
// email (EM-back-in-stock), the wishlist (GR-wishlist) and the bag drawer
// (GR-drawer). Rendered inside the store layout against this branch's test
// database; every row made here carries a random suffix and is removed in afterAll.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { randomBytes } from "node:crypto";

const req = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => req.headers }));
const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: nav.push, refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

import { prisma } from "@/lib/db";
import { resetRateLimits } from "@/lib/rate-limit";
import { packAmount, unitPriceLine } from "@/lib/shop/unit-price";
import { inSentenceName } from "@/lib/email/words";
import { backInStockEmail } from "@/lib/email/shopper-emails";
import { RESTOCK_ERRORS, RESTOCK_LIMITS, backInStockAfterSave, queueBackInStock, requestRestock, restockIpAllowed } from "@/lib/shop/restock";
import { groceryCard, groceryExtras, isGrocery } from "@/lib/shop/grocery";
import { updateProduct } from "@/lib/dashboard/products";
import { restockAction } from "@/app/[store]/p/[product]/restock-action";
import { freeDeliveryBand } from "@/components/storefront/GroceryDrawer";
import StoreLayout from "@/app/[store]/layout";
import ProductPage from "@/app/[store]/p/[product]/page";
import WishlistPage from "@/app/[store]/wishlist/page";

const SUFFIX = randomBytes(4).toString("hex");
const BASE = "https://shop.example.test";
const storeIds: string[] = [];
const savedEnv = { url: process.env.BETTER_AUTH_URL, rate: process.env.RATE_LIMIT };

type Row = { id: string; slug: string; name: string };
let grocer: Row;
let other: Row;
let street: Row;
let berries: { id: string; slug: string };
let potatoes: { id: string; slug: string };
let milk: { id: string; slug: string };
let sized: { id: string; slug: string };
let foreign: { id: string; slug: string };
let streetCap: { id: string; slug: string };

const mail = (tag: string) => `gp-${tag}-${SUFFIX}@example.test`;

async function makeStore(tag: string, data: Record<string, unknown> = {}): Promise<Row> {
  const s = await prisma.store.create({
    data: {
      slug: `gp-${tag}-${SUFFIX}`,
      name: `Grocer ${tag}`,
      ...data,
      subscription: { create: { plan: "starter", status: "active", amountCents: 57500 } },
    },
  });
  storeIds.push(s.id);
  return { id: s.id, slug: s.slug, name: s.name };
}

async function makeProduct(storeId: string, data: Record<string, unknown>) {
  return prisma.storeProduct.create({ data: { storeId, priceCents: 1000, ...data } as never, select: { id: true, slug: true } });
}

async function show(node: ReactNode) {
  let out!: ReturnType<typeof render>;
  await act(async () => {
    out = render(<>{node}</>);
  });
  return out;
}
const p = (store: string) => ({ params: Promise.resolve({ store }) });
const pp = (store: string, product: string) => ({ params: Promise.resolve({ store, product }) });
async function inStore(slug: string, page: Promise<ReactNode> | ReactNode) {
  const child = await page;
  return show(await StoreLayout({ children: child, ...p(slug) }));
}
const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
};
const asks = (productId: string) => prisma.storeRestockRequest.findMany({ where: { productId }, orderBy: { createdAt: "asc" } });
const outbox = (storeId: string) => prisma.emailOutbox.findMany({ where: { storeId, kind: "back_in_stock" }, orderBy: { createdAt: "asc" } });

beforeAll(async () => {
  process.env.BETTER_AUTH_URL = BASE;
  delete process.env.RATE_LIMIT;
  grocer = await makeStore("grocer", { kind: "Grocery", deliveryCents: 9500, freeDeliveryFromCents: 50000 });
  other = await makeStore("other", { kind: "Grocery" });
  street = await makeStore("street", { kind: "Streetwear" });
  const fruit = await prisma.storeCategory.create({ data: { storeId: grocer.id, name: "Fruit & veg", subs: { create: [{ name: "Fruit" }, { name: "Veg" }] } }, include: { subs: true } });
  const sub = (n: string) => fruit.subs.find((s) => s.name === n)!.id;
  berries = await makeProduct(grocer.id, {
    slug: "strawberries",
    name: "Strawberries",
    description: "250 g punnet, picked this week.",
    priceCents: 4500,
    stock: 6,
    category: "Fruit & veg",
    categoryId: fruit.id,
    subCategoryId: sub("Fruit"),
    soldBy: "kilo",
    galleryUrls: ["https://img.example.test/b2.jpg"],
    imageUrl: "https://img.example.test/b1.jpg",
  });
  potatoes = await makeProduct(grocer.id, {
    slug: "potatoes",
    name: "Potatoes (7 kg)",
    priceCents: 8900,
    compareAtCents: 9900,
    stock: 0,
    category: "Fruit & veg",
    categoryId: fruit.id,
    subCategoryId: sub("Veg"),
    soldBy: "kilo",
  });
  milk = await makeProduct(grocer.id, { slug: "milk", name: "Milk", priceCents: 2500, stock: 40, category: "Dairy & eggs" });
  sized = await makeProduct(grocer.id, {
    slug: "eggs",
    name: "Eggs",
    stock: 4,
    category: "Dairy & eggs",
    sizes: { create: [{ label: "6", stock: 4 }] },
  });
  foreign = await makeProduct(other.id, { slug: "potatoes", name: "Potatoes", stock: 0 });
  streetCap = await makeProduct(street.id, { slug: "cap", name: "Cap", stock: 0, priceCents: 25000 });
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  nav.push.mockReset();
  req.headers = new Headers();
  if (savedEnv.rate === undefined) delete process.env.RATE_LIMIT;
  else process.env.RATE_LIMIT = savedEnv.rate;
  resetRateLimits();
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.emailOutbox.deleteMany({ where: { storeId: { in: storeIds } } });
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  process.env.BETTER_AUTH_URL = savedEnv.url;
});

describe("price per kilo or litre", () => {
  it("reads the pack size from the name, then the description", () => {
    expect(unitPriceLine({ priceCents: 4500, soldBy: "kilo", name: "Strawberries", description: "250 g punnet, picked this week." })).toBe("R180/kg");
    expect(unitPriceLine({ priceCents: 8900, soldBy: "kilo", name: "Potatoes (7 kg)", description: "" })).toBe("R12.71/kg");
    expect(unitPriceLine({ priceCents: 12900, soldBy: "litre", name: "Olive oil 500 ml", description: "" })).toBe("R258/litre");
    expect(unitPriceLine({ priceCents: 3000, soldBy: "litre", name: "Juice (1,5 l)", description: "" })).toBe("R20/litre");
  });

  it("shows no line for a product sold each, without a pack size, or in the wrong measure", () => {
    expect(unitPriceLine({ priceCents: 4500, soldBy: "each", name: "Strawberries 250 g", description: "" })).toBeNull();
    expect(unitPriceLine({ priceCents: 4500, soldBy: "kilo", name: "Bread", description: "Baked today." })).toBeNull();
    expect(unitPriceLine({ priceCents: 4500, soldBy: "kilo", name: "Milk 2 l", description: "" })).toBeNull();
    expect(packAmount("0 kg", "kilo")).toBeNull();
    expect(packAmount("2 large eggs", "litre")).toBeNull();
    expect(packAmount("750 ml", "kilo")).toBeNull();
  });
});

describe("EM-back-in-stock", () => {
  it("uses the drawn words, in the store's own frame", () => {
    const e = backInStockEmail({ storeName: "Kgosi demo: Grocery", productName: "Strawberries", price: "R45", url: `${BASE}/s/p/strawberries` }, BASE);
    expect(e.subject).toBe("Strawberries are back");
    expect(e.text).toContain("Kgosi demo: Grocery");
    expect(e.text).toContain("Back in stock");
    expect(e.text).toContain("Strawberries are back.");
    expect(e.text).toContain("You asked us to tell you when strawberries were back at Kgosi demo: Grocery. They are, at R45.");
    expect(e.text).toContain(`See strawberries: ${BASE}/s/p/strawberries`);
    expect(e.text).toContain("This is the one email you asked for. We won’t email you about strawberries again unless you ask.");
    expect(e.text).toContain("You get this email because you asked Kgosi demo: Grocery to tell you when this was back. Store runs on Kgosi.");
    expect(e.html).toContain("font:400 26px/1 'Instrument Serif'");
  });

  it("keeps a name that starts with capitals as it is", () => {
    expect(inSentenceName("BBQ sauce")).toBe("BBQ sauce");
    expect(inSentenceName("Strawberries")).toBe("strawberries");
    expect(inSentenceName("7 kg potatoes")).toBe("7 kg potatoes");
  });
});

describe("back-in-stock asks", () => {
  it("saves one open ask per email and product, lower-cased, and answers the same for a repeat", async () => {
    expect(await requestRestock(grocer.slug, "potatoes", { email: `  ${mail("Ana").toUpperCase()} ` })).toEqual({ ok: true, email: mail("ana") });
    expect(await requestRestock(grocer.slug, "potatoes", { email: mail("ana") })).toEqual({ ok: true, email: mail("ana") });
    const rows = (await asks(potatoes.id)).filter((r) => r.email === mail("ana"));
    expect(rows).toHaveLength(1);
    expect(rows[0].storeId).toBe(grocer.id);
    expect(rows[0].sentAt).toBeNull();
  });

  it("refuses a bad or too long email, an unknown store or product, and another store's product", async () => {
    expect(await requestRestock(grocer.slug, "potatoes", { email: "not-an-email" })).toEqual({ ok: false, error: RESTOCK_ERRORS.email });
    expect(await requestRestock(grocer.slug, "potatoes", { email: `${"a".repeat(300)}@example.test` })).toEqual({ ok: false, error: RESTOCK_ERRORS.email });
    expect(await requestRestock(`nope-${SUFFIX}`, "potatoes", { email: mail("x") })).toEqual({ ok: false, error: RESTOCK_ERRORS.closed });
    expect(await requestRestock(grocer.slug, "nothing-here", { email: mail("x") })).toEqual({ ok: false, error: RESTOCK_ERRORS.closed });
    expect(await requestRestock(grocer.slug, "x".repeat(81), { email: mail("x") })).toEqual({ ok: false, error: RESTOCK_ERRORS.closed });
    // The other store's potatoes share the slug, but an ask on this store only reaches this store's product.
    await requestRestock(grocer.slug, "potatoes", { email: mail("x") });
    expect(await asks(foreign.id)).toHaveLength(0);
    await prisma.storeRestockRequest.deleteMany({ where: { email: mail("x") } });
  });

  it("asks only for a Grocery store's product sold without sizes", async () => {
    const tee = await makeProduct(street.id, { slug: "tee", name: "Tee", stock: 0 });
    expect(await requestRestock(street.slug, "tee", { email: mail("tee") })).toEqual({ ok: false, error: RESTOCK_ERRORS.closed });
    const sized = await makeProduct(grocer.id, { slug: "sized-box", name: "Sized box", stock: 0, sizes: { create: [{ label: "Small", stock: 0 }] } });
    expect(await requestRestock(grocer.slug, "sized-box", { email: mail("sized") })).toEqual({ ok: false, error: RESTOCK_ERRORS.closed });
    expect(await asks(tee.id)).toHaveLength(0);
    expect(await asks(sized.id)).toHaveLength(0);
  });

  it("keeps nothing for a filled-in honeypot or a product in stock, though it answers the same", async () => {
    expect(await requestRestock(grocer.slug, "potatoes", { email: mail("bot"), company: "Spam Co" })).toEqual({ ok: true, email: mail("bot") });
    expect(await requestRestock(grocer.slug, "milk", { email: mail("milk") })).toEqual({ ok: true, email: mail("milk") });
    expect(await prisma.storeRestockRequest.count({ where: { email: { in: [mail("bot"), mail("milk")] } } })).toBe(0);
  });

  it("is rate limited per address, per address and store, and per store", async () => {
    process.env.RATE_LIMIT = "on";
    const now = 5_000_000;
    for (let i = 0; i < RESTOCK_LIMITS.perIp.limit; i++) expect(restockIpAllowed("9.9.9.9", now)).toBe(true);
    expect(restockIpAllowed("9.9.9.9", now)).toBe(false);
    for (let i = 0; i < RESTOCK_LIMITS.perIpStore.limit; i++) expect((await requestRestock(grocer.slug, "potatoes", { email: mail(`r${i}`) }, "8.8.8.8")).ok).toBe(true);
    expect(await requestRestock(grocer.slug, "potatoes", { email: mail("r9") }, "8.8.8.8")).toEqual({ ok: false, error: RESTOCK_ERRORS.tooMany });
    await prisma.storeRestockRequest.deleteMany({ where: { email: { startsWith: `gp-r` } } });
  });

  it("goes through the server action, which checks the address first", async () => {
    req.headers = new Headers({ "x-forwarded-for": "7.7.7.7" });
    expect(await restockAction("Bad Slug!", "potatoes", { done: false, error: null }, form({ email: mail("act") }))).toEqual({ done: false, error: RESTOCK_ERRORS.closed });
    expect(await restockAction(grocer.slug, "potatoes", { done: false, error: null }, form({ email: "nope" }))).toEqual({ done: false, error: RESTOCK_ERRORS.email });
    expect(await restockAction(grocer.slug, "potatoes", { done: false, error: null }, form({ email: mail("act") }))).toEqual({ done: true, email: mail("act") });
    process.env.RATE_LIMIT = "on";
    for (let i = 0; i < RESTOCK_LIMITS.perIp.limit; i++) restockIpAllowed("7.7.7.7");
    expect(await restockAction(grocer.slug, "potatoes", { done: false, error: null }, form({ email: mail("act2") }))).toEqual({ done: false, error: RESTOCK_ERRORS.tooMany });
  });
});

describe("the back-in-stock email goes once", () => {
  const save = (stock: string) =>
    updateProduct({ id: grocer.id }, potatoes.id, { name: "Potatoes (7 kg)", price: "89", compareAt: "99", stock, category: "Fruit & veg", active: "on" });

  it("queues one email per open ask when the owner's stock goes from 0 to more, and marks them sent", async () => {
    await requestRestock(grocer.slug, "potatoes", { email: mail("bo") });
    const open = (await asks(potatoes.id)).filter((a) => a.sentAt === null).map((a) => a.email).sort();
    expect(open.length).toBeGreaterThanOrEqual(2);
    expect((await save("0")).ok).toBe(true);
    expect(await outbox(grocer.id)).toHaveLength(0);
    expect((await save("5")).ok).toBe(true);
    const mails = await outbox(grocer.id);
    expect(mails.map((m) => m.to).sort()).toEqual(open);
    expect(mails[0].subject).toBe("Potatoes (7 kg) are back");
    expect(mails[0].body).toContain(`See potatoes (7 kg): ${BASE}/${grocer.slug}/p/potatoes`);
    expect(mails[0].dedupeKey).toMatch(/^back_in_stock:/);
    expect((await asks(potatoes.id)).every((a) => a.sentAt !== null)).toBe(true);
    // More stock on top sends nothing again.
    await save("8");
    expect(await outbox(grocer.id)).toHaveLength(open.length);
    // Running the queue again by hand finds no open ask.
    expect(await queueBackInStock(grocer.id, potatoes.id)).toBe(0);
  });

  it("lets the same email ask again after its email went, and sends that ask on the next restock", async () => {
    await save("0");
    expect((await requestRestock(grocer.slug, "potatoes", { email: mail("ana") })).ok).toBe(true);
    expect((await asks(potatoes.id)).filter((a) => a.email === mail("ana"))).toHaveLength(2);
    await save("3");
    expect((await outbox(grocer.id)).filter((m) => m.to === mail("ana"))).toHaveLength(2);
  });

  it("sends nothing for a hidden product, or one of another store", async () => {
    await prisma.storeProduct.update({ where: { id: potatoes.id }, data: { stock: 0, active: false } });
    await prisma.storeRestockRequest.create({ data: { storeId: grocer.id, productId: potatoes.id, email: mail("hid") } });
    expect(await queueBackInStock(grocer.id, potatoes.id)).toBe(0);
    expect(await queueBackInStock(other.id, potatoes.id)).toBe(0);
    await prisma.storeProduct.update({ where: { id: potatoes.id }, data: { stock: 0, active: true } });
  });

  it("never fails the owner's save when the email can't be queued", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(prisma.storeProduct, "findFirst").mockRejectedValueOnce(new Error("down"));
    await expect(backInStockAfterSave(grocer.id, potatoes.id)).resolves.toBeUndefined();
    expect(err).toHaveBeenCalledWith("[restock] not queued", { status: "failed" });
    expect(JSON.stringify(err.mock.calls)).not.toContain("@");
  });
});

describe("GA-product", () => {
  it("shows the breadcrumb, sub-aisle, name, price per kilo, description, store rows and More from the store", async () => {
    await inStore(grocer.slug, ProductPage(pp(grocer.slug, "strawberries")));
    const crumbs = screen.getByRole("link", { name: "Aisles" }).parentElement!;
    expect(crumbs.textContent).toBe("Aisles / Fruit & veg / Strawberries");
    expect(within(crumbs).getByRole("link", { name: "Fruit & veg" })).toHaveAttribute("href", `/${grocer.slug}/shop?category=Fruit%20%26%20veg`);
    expect(screen.getByRole("heading", { level: 1, name: "Strawberries" })).toBeInTheDocument();
    expect(screen.getAllByText("Fruit").length).toBeGreaterThan(0);
    expect(screen.getAllByText("R45").length).toBeGreaterThan(0);
    expect(screen.getByText("R180/kg")).toBeInTheDocument();
    expect(screen.getByText("250 g punnet, picked this week.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Add to bag/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save to wishlist" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Share this product" })).toBeInTheDocument();
    expect(screen.getByText("More from the store")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "You might also like" })).toBeInTheDocument();
    // The first store row is open, the others closed; each opens and closes.
    const delivery = screen.getByRole("button", { name: /Delivery/ });
    expect(delivery).toHaveAttribute("aria-expanded", "true");
    const payment = screen.getByRole("button", { name: /Payment/ });
    expect(payment).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(payment);
    expect(payment).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(delivery);
    expect(delivery).toHaveAttribute("aria-expanded", "false");
    // Two photos: the second thumb shows the second photo.
    fireEvent.click(screen.getByRole("button", { name: "Photo 2 of 2" }));
    expect(screen.getByRole("img", { name: "Strawberries" })).toHaveAttribute("src", "https://img.example.test/b2.jpg");
  });

  it("adds the chosen quantity to the bag and opens the Grocery bag drawer", async () => {
    await inStore(grocer.slug, ProductPage(pp(grocer.slug, "strawberries")));
    const more = screen.getByRole("button", { name: "Increase quantity" });
    const less = screen.getByRole("button", { name: "Decrease quantity" });
    expect(less).toBeDisabled();
    fireEvent.click(more);
    fireEvent.click(less);
    fireEvent.click(more);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Add to bag/ }));
    });
    const bag = screen.getByRole("dialog", { name: "Your bag" });
    expect(bag).toHaveAttribute("aria-hidden", "false");
    expect(within(bag).getByText("(1)")).toBeInTheDocument();
    expect(within(bag).getAllByText("R90")).toHaveLength(2);
    expect(within(bag).getByText("R410 away from free delivery")).toBeInTheDocument();
    expect(within(bag).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "18");
    expect(within(bag).getByText("Delivery is worked out at checkout.")).toBeInTheDocument();
    expect(within(bag).getByText("Subtotal")).toBeInTheDocument();
    fireEvent.click(within(bag).getByRole("button", { name: "One more Strawberries" }));
    expect(within(bag).getAllByText("R135")).toHaveLength(2);
    fireEvent.click(within(bag).getByRole("button", { name: "One fewer Strawberries" }));
    fireEvent.click(within(bag).getByRole("button", { name: /Checkout/ }));
    expect(nav.push).toHaveBeenCalledWith(`/${grocer.slug}/checkout`);
    fireEvent.click(within(bag).getByRole("button", { name: "View bag", hidden: true }));
    expect(nav.push).toHaveBeenCalledWith(`/${grocer.slug}/cart`);
    await act(async () => {
      fireEvent.click(within(bag).getByRole("button", { name: "Remove Strawberries", hidden: true }));
    });
    expect(within(bag).getByText("Your bag is empty")).toBeInTheDocument();
  });

  it("closes the drawer with its button, the scrim and Escape", async () => {
    await inStore(grocer.slug, ProductPage(pp(grocer.slug, "strawberries")));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Add to bag/ }));
    });
    const bag = screen.getByRole("dialog", { name: "Your bag" });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(bag).toHaveAttribute("aria-hidden", "true");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Add to bag/ }));
    });
    fireEvent.click(within(bag).getByRole("button", { name: "Close bag" }));
    expect(bag).toHaveAttribute("aria-hidden", "true");
  });

  it("GR-product-saved: the heart saves it, then shows saved and goes to the wishlist", async () => {
    await inStore(grocer.slug, ProductPage(pp(grocer.slug, "strawberries")));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Save to wishlist" }));
    });
    const saved = screen.getByRole("link", { name: "Saved to your wishlist" });
    expect(saved).toHaveAttribute("aria-pressed", "true");
    expect(saved).toHaveAttribute("href", `/${grocer.slug}/wishlist`);
    expect(JSON.parse(window.localStorage.getItem(`kgosi-wishlist:${grocer.slug}`)!)).toEqual([berries.id]);
  });

  it("shares with the phone's share sheet, else copies the link, else shows it", async () => {
    await inStore(grocer.slug, ProductPage(pp(grocer.slug, "strawberries")));
    const url = `${BASE}/${grocer.slug}/p/strawberries`;
    const shareFn = vi.fn(async () => {});
    Object.defineProperty(navigator, "share", { value: shareFn, configurable: true });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Share this product" }));
    });
    expect(shareFn).toHaveBeenCalledWith({ title: "Strawberries", url });
    Object.defineProperty(navigator, "share", { value: undefined, configurable: true });
    const write = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText: write }, configurable: true });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Share this product" }));
    });
    expect(write).toHaveBeenCalledWith(url);
    expect(screen.getByRole("status")).toHaveTextContent("Link copied.");
    write.mockRejectedValueOnce(new Error("blocked"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Share this product" }));
    });
    expect(screen.getByRole("status")).toHaveTextContent(`Copy this link: ${url}`);
  });

  it("keeps the original product page for a Grocery product with sizes and for other stores", async () => {
    await inStore(grocer.slug, ProductPage(pp(grocer.slug, "eggs")));
    expect(screen.queryByRole("button", { name: "Share this product" })).toBeNull();
    expect(screen.getByRole("link", { name: /Back to shop/ })).toBeInTheDocument();
    cleanup();
    await inStore(street.slug, ProductPage(pp(street.slug, "cap")));
    expect(screen.queryByText("Email me when it’s back")).toBeNull();
    expect(screen.getByRole("link", { name: /Back to shop/ })).toBeInTheDocument();
    expect(sized.id).toBeTruthy();
    expect(streetCap.id).toBeTruthy();
  });
});

describe("GR-product-soldout and GR-product-notify", () => {
  it("asks for an email, then shows the drawn answer", async () => {
    await inStore(grocer.slug, ProductPage(pp(grocer.slug, "potatoes")));
    expect(screen.getByText("Sold out", { selector: "span" })).toBeInTheDocument();
    expect(screen.queryByText(/\/kg$/)).toBeNull();
    expect(screen.getByText("R99")).toBeInTheDocument();
    expect(screen.getByText("Sold out for now. Leave your email and we’ll tell you once, when it’s back.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Add to bag/ })).toBeNull();
    const box = screen.getByLabelText("Email");
    expect(box).toHaveAttribute("placeholder", "you@email.com");
    expect(box).toHaveAttribute("maxLength", "254");
    fireEvent.change(box, { target: { value: mail("page") } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Email me when it’s back/ }));
    });
    expect(await screen.findByRole("status")).toHaveTextContent(`We’ll email ${mail("page")} once, when potatoes (7 kg) are back. Nothing else.`);
    expect(screen.getByText("You’ll get an email").closest("[aria-disabled]")).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByLabelText("Email")).toBeNull();
    expect((await asks(potatoes.id)).some((a) => a.email === mail("page") && a.sentAt === null)).toBe(true);
  });

  it("shows the refusal under the box", async () => {
    process.env.RATE_LIMIT = "on";
    for (let i = 0; i < RESTOCK_LIMITS.perIp.limit; i++) restockIpAllowed("unknown");
    await inStore(grocer.slug, ProductPage(pp(grocer.slug, "potatoes")));
    fireEvent.change(screen.getByLabelText("Email"), { target: { value: mail("late") } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Email me when it’s back/ }));
    });
    expect(await screen.findByRole("alert")).toHaveTextContent(RESTOCK_ERRORS.tooMany);
    expect(screen.getByLabelText("Email")).toHaveAttribute("aria-invalid", "true");
  });
});

describe("GR-wishlist", () => {
  it("shows saved products in the small grid with the price per kilo, and removes them", async () => {
    window.localStorage.setItem(`kgosi-wishlist:${grocer.slug}`, JSON.stringify([berries.id, milk.id]));
    await inStore(grocer.slug, WishlistPage(p(grocer.slug)));
    expect(screen.getByText("Saved · 2 pieces")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Wishlist" })).toBeInTheDocument();
    expect(screen.getByText("Fruit · R180/kg")).toBeInTheDocument();
    expect(screen.getAllByText("Dairy & eggs").length).toBeGreaterThan(0);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Remove Milk from wishlist" }));
    });
    expect(screen.getByText("Saved · 1 piece")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Remove Strawberries from wishlist" }));
    });
    expect(screen.getByText("Nothing saved yet")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse the collection" })).toHaveAttribute("href", `/${grocer.slug}/shop`);
  });

  it("keeps the original wishlist for other stores", async () => {
    await inStore(street.slug, WishlistPage(p(street.slug)));
    expect(screen.getByText("Saved — 0 pieces")).toBeInTheDocument();
  });
});

describe("Grocery helpers", () => {
  it("knows Grocery stores and builds cards with or without the unit line", async () => {
    expect(isGrocery(" Grocery ")).toBe(true);
    expect(isGrocery("Bakery")).toBe(false);
    expect(isGrocery(null)).toBe(false);
    expect(await groceryExtras(grocer.id, [])).toEqual(new Map());
    const extras = await groceryExtras(grocer.id, [berries.id, foreign.id]);
    expect(extras.get(berries.id)).toEqual({ soldBy: "kilo", sub: "Fruit" });
    expect(extras.has(foreign.id)).toBe(false);
    const product = (await prisma.storeProduct.findUniqueOrThrow({ where: { id: berries.id }, include: { sizes: true } })) as never;
    expect(groceryCard(grocer.slug, product, extras.get(berries.id)).kicker).toBe("Fruit · R180/kg");
    expect(groceryCard(grocer.slug, product, extras.get(berries.id), false).kicker).toBe("Fruit");
    expect(groceryCard(grocer.slug, { ...(product as object), category: "" } as never, { soldBy: "kilo", sub: null }).kicker).toBe("Other · R180/kg");
  });

  it("draws the free delivery band only under the store's amount", () => {
    expect(freeDeliveryBand(23400, 50000)).toEqual({ text: "R266 away from free delivery", pct: 47 });
    expect(freeDeliveryBand(50000, 50000)).toBeNull();
    expect(freeDeliveryBand(100, null)).toBeNull();
  });
});
