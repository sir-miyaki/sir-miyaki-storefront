// Step 16, the Phone accessories demo: the "Kgosi demo: Phone accessories"
// store from its migration and the PH-home, PH-categories, PH-shop,
// PH-product, PH-bag and PH-phones screens on the Grocery template. The
// pick-your-phone filter keeps the shopper's phones only in their browser,
// by the store's own list of the drawing's made-up phone names; the phone
// picked for a bag line is read again at checkout and kept only when the
// product is made for it. Prices stay on the server; an order is paid only by
// a verified notice. The demo rows are read, never changed; the test's own
// store carries a random suffix and goes in afterAll.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type React from "react";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { randomBytes } from "node:crypto";

vi.mock("next/headers", () => ({ headers: async () => new Headers({ "x-real-ip": "198.51.100.48" }), cookies: async () => ({ get: () => undefined }) }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

import { prisma } from "@/lib/db";
import { encryptSecret } from "@/lib/crypto";
import StoreLayout from "@/app/[store]/layout";
import StoreHomePage from "@/app/[store]/(home)/page";
import StoreCategoriesPage from "@/app/[store]/categories/page";
import StoreCategoryPage from "@/app/[store]/categories/[category]/page";
import ProductPage from "@/app/[store]/p/[product]/page";
import StorePhonesPage from "@/app/[store]/phones/page";
import { CartContext } from "@/app/cart/CartProvider";
import { checkBagAction, type BagCheck } from "@/app/[store]/cart/bag-action";
import { GroceryBag } from "@/components/storefront/GroceryBag";
import { PhoneBar, PhonePick } from "@/components/storefront/phones/Phones";
import { placeOrder } from "@/lib/shop/checkout";
import { markOrderPaid } from "@/lib/shop/paid";
import { cancelOrder } from "@/lib/shop/order-cancel";
import { readPrefs, sanitizePrefs } from "@/lib/shop/line-prefs";
import { shelfLook, withPhone } from "@/lib/shop/shelf-looks";
import { FIRST_LABEL, MAX_PHONES, addPhone, fitLine, fitsPhone, matchModels, phonesKey, readPhones, sanitizePhones, savedLine, startPhones, writePhones } from "@/lib/shop/phones";
import { isGroupIcon } from "@/lib/dashboard/aisle-words";
import { ICON_NAMES } from "@/app/fonts";
import { fakeKey } from "./support/fake-keys";

const DEMO = "kgosi-demo-phone-accessories";
const MODELS = ["Demo phone A2", "Demo phone A2 Plus", "Demo phone B7"];
const CASE = "demo_phone_silicone-case";
const CHARGER = "demo_phone_wall-charger";
const EARBUDS = "demo_phone_earbuds";
const SUFFIX = randomBytes(4).toString("hex");
const OWN = { id: "1" + "0".repeat(6) + "8", key: `merchant${SUFFIX}`, pass: fakeKey("sk", "test", `ph${SUFFIX}`) };
const shopperIn = { name: "Thandi M", email: "thandi@example.com", phone: "0820000000", address: "1 Test Street, Pretoria" };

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

let shop: { id: string; slug: string };
let ids: { kase: string; cable: string };

beforeAll(async () => {
  document.cookie = "kgosi-count-visits=0; Path=/";
  process.env.PAYFAST_MODE = "sandbox";
  shop = await prisma.store.create({
    data: {
      slug: `ph-${SUFFIX}`, name: `Phones ${SUFFIX}`, kind: "Phone accessories", phoneModels: ["Test phone 1", "Test phone 2"], deliveryCents: 6500, freeDeliveryFromCents: 50000,
      contactEmail: "hello@phones.example", payfastMerchantId: OWN.id, payfastMerchantKey: OWN.key, payfastPassphrase: encryptSecret(OWN.pass),
      subscription: { create: { plan: "starter", status: "active", amountCents: 57500, complimentary: true } },
    },
  });
  const kase = await prisma.storeProduct.create({ data: { storeId: shop.id, slug: "case", name: "Case", priceCents: 24900, stock: 5, fits: ["Test phone 1"], colours: { create: [{ name: "Black", hex: "#1E2124" }] } } });
  const cable = await prisma.storeProduct.create({ data: { storeId: shop.id, slug: "cable", name: "Cable", priceCents: 14900, stock: 5, fitNote: "Fits all USB-C phones" } });
  ids = { kase: kase.id, cable: cable.id };
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

afterAll(async () => {
  await prisma.storeOrder.deleteMany({ where: { storeId: shop.id } });
  await prisma.store.deleteMany({ where: { id: shop.id } });
});

describe("the phones on this device (lib/shop/phones)", () => {
  it("keeps only the store's phones, once each, with a plain label", () => {
    expect(sanitizePhones({ phones: [{ model: "Demo phone B7", label: "Thandi's phone" }, { model: "Demo phone B7", label: "x" }, { model: "Other brand X", label: "y" }, { model: "Demo phone A2", label: "<b>" }, null], current: "Demo phone A2" }, MODELS)).toEqual({
      phones: [{ model: "Demo phone B7", label: "Thandi's phone" }, { model: "Demo phone A2", label: FIRST_LABEL }],
      current: "Demo phone A2",
    });
    expect(sanitizePhones({ phones: [{ model: "Demo phone B7" }], current: "Gone" }, MODELS)).toEqual({ phones: [{ model: "Demo phone B7", label: FIRST_LABEL }], current: "Demo phone B7" });
    for (const bad of [null, "x", [], { phones: "no" }]) expect(sanitizePhones(bad, MODELS)).toEqual({ phones: [], current: "" });
    const many = Array.from({ length: 9 }, (_, i) => ({ model: `M${i}`, label: "L" }));
    expect(sanitizePhones({ phones: many }, many.map((m) => m.model)).phones).toHaveLength(MAX_PHONES);
  });

  it("opens a demo on its first phone, and a real store on none", () => {
    expect(startPhones(MODELS, true)).toEqual({ phones: [{ model: "Demo phone A2", label: "Your phone" }], current: "Demo phone A2" });
    expect(startPhones(MODELS, false)).toEqual({ phones: [], current: "" });
    expect(startPhones([], true)).toEqual({ phones: [], current: "" });
    expect(readPhones("s", MODELS, true).current).toBe("Demo phone A2");
    writePhones("s", { phones: [{ model: "Demo phone B7", label: "Your phone" }], current: "Demo phone B7" }, MODELS);
    expect(readPhones("s", MODELS, true)).toEqual({ phones: [{ model: "Demo phone B7", label: "Your phone" }], current: "Demo phone B7" });
    window.localStorage.setItem(phonesKey("s"), "{nope");
    expect(readPhones("s", MODELS, false)).toEqual({ phones: [], current: "" });
  });

  it("adds, picks and matches phones, and says what fits", () => {
    const one = addPhone({ phones: [], current: "" }, "Demo phone A2");
    expect(one).toEqual({ phones: [{ model: "Demo phone A2", label: "Your phone" }], current: "Demo phone A2" });
    const two = addPhone(one, "Demo phone B7");
    expect(two.phones[1]).toEqual({ model: "Demo phone B7", label: "Phone 2" });
    expect(addPhone(two, "Demo phone A2").current).toBe("Demo phone A2");
    const full = { phones: Array.from({ length: MAX_PHONES }, (_, i) => ({ model: `M${i}`, label: "L" })), current: "M0" };
    expect(addPhone(full, "New")).toBe(full);
    expect(matchModels(MODELS, "a2")).toEqual(["Demo phone A2", "Demo phone A2 Plus"]);
    expect(matchModels(MODELS, "demo b7")).toEqual(["Demo phone B7"]);
    expect(matchModels(MODELS, "  ")).toEqual([]);
    expect(fitsPhone([], "")).toBe(true);
    expect(fitsPhone(["Demo phone A2"], "Demo phone A2")).toBe(true);
    expect(fitsPhone(["Demo phone A2"], "Demo phone B7")).toBe(false);
    expect(fitsPhone(["Demo phone A2"], "")).toBe(false);
    expect(fitLine([], "Fits all USB-C phones", "x")).toBe("Fits all USB-C phones");
    expect(fitLine([], " ", "x")).toBeNull();
    expect(fitLine(["Demo phone A2"], "", "Demo phone A2")).toBe("Fits your phone");
    expect(fitLine(["Demo phone A2"], "", "Demo phone B7")).toBeNull();
    expect(savedLine("Your phone")).toBe("Saved on this device");
    expect(savedLine("Thandi's phone")).toBe("Saved as Thandi's phone");
    expect(withPhone("Fits {phone}", "Demo phone A2")).toBe("Fits Demo phone A2");
    expect(withPhone("Fits {phone}", "")).toBe("Fits your phone");
  });

  it("keeps a line's phone only when it reads as a phone name", () => {
    expect(sanitizePrefs({ "a|": { ifSoldOut: "swap", remind: false, phone: "Demo phone A2" } })).toEqual({ "a|": { ifSoldOut: "swap", remind: false, phone: "Demo phone A2" } });
    expect(sanitizePrefs({ "a|": { ifSoldOut: "swap", remind: false, phone: "<script>" } })).toEqual({ "a|": { ifSoldOut: "swap", remind: false } });
  });
});

describe("the demo store's rows", () => {
  it("sets the footer towns HD, PT and PH draw", async () => {
    const rows = await prisma.store.findMany({ where: { slug: { in: ["kgosi-demo-home-decor", "kgosi-demo-pet-supplies", DEMO] } }, select: { slug: true, town: true } });
    expect(Object.fromEntries(rows.map((r) => [r.slug, r.town]))).toEqual({ "kgosi-demo-home-decor": "Johannesburg", "kgosi-demo-pet-supplies": "Midrand", [DEMO]: "Sandton" });
  });

  it("seeds the drawn categories, counts, icons, phones and products, with no other brand", async () => {
    const store = await prisma.store.findUniqueOrThrow({ where: { slug: DEMO }, include: { categories: { orderBy: { sortOrder: "asc" }, include: { products: true, subs: { orderBy: { sortOrder: "asc" } } } }, deliverySlots: true } });
    expect(store).toMatchObject({ name: "Kgosi demo: Phone accessories", kind: "Phone accessories", isDemo: true, colorPrimary: "#2C3E66", deliveryCents: 6500, freeDeliveryFromCents: 50000, slotCutoffMinute: 840, slotClosedDays: "0,6", phoneModels: MODELS });
    expect(store.deliverySlots.map((s) => [s.startMinute, s.endMinute])).toEqual([[540, 1020]]);
    expect(store.categories.map((c) => [c.name, c.products.length])).toEqual([
      ["Cases", 2], ["Screen guards", 0], ["Charging", 3], ["Cables", 1], ["Power banks", 0], ["Audio", 1], ["Car & mounts", 0], ["Watch straps", 0],
    ]);
    expect(store.categories[2].subs.map((s) => s.name)).toEqual(["Chargers", "Cables", "Sets"]);
    for (const c of store.categories) expect(isGroupIcon(c.icon) && (ICON_NAMES as readonly string[]).includes(c.icon)).toBe(true);
    const products = await prisma.storeProduct.findMany({ where: { storeId: store.id } });
    expect(products.every((x) => (x.imageUrl === null || x.imageUrl.startsWith("/demo/phone-accessories/")) && x.fits.every((f) => MODELS.includes(f)))).toBe(true);
    expect(products.filter((x) => x.featured)).toHaveLength(6);
    const kase = products.find((x) => x.id === CASE)!;
    expect(kase.fitRows).toEqual(["Demo phone A2|Yes", "Demo phone A2 Plus|No, see the Plus case", "Demo phone B7|No"]);
    expect(shelfLook("Phone accessories")).toMatchObject({ heroPrimary: "Shop what fits", firstCategory: "Charging", special: { menu: "My phones", path: "phones" } });
  });
});

describe("PH-home, PH-categories and PH-shop", () => {
  it("draws the home page with the Your phone card and what fits it", async () => {
    const view = await inStore(DEMO, StoreHomePage(p(DEMO)));
    const main = view.container.querySelector("main")!;
    const charging = await prisma.storeCategory.findFirstOrThrow({ where: { store: { slug: DEMO }, name: "Charging" } });
    expect(within(main).getByRole("heading", { level: 1 }).textContent).toBe("Cases and chargers that fit your phone.");
    expect(within(main).getByRole("link", { name: /Shop what fits/ }).getAttribute("href")).toBe(`/${DEMO}/categories/${charging.id}`);
    expect(within(main).getByRole("link", { name: "Add your phone" }).getAttribute("href")).toBe(`/${DEMO}/phones`);
    expect(within(main).getByText("Your phone")).toBeInTheDocument();
    expect(within(main).getByText("Tell us your phone once and the shop only shows cases and screen guards that fit it.")).toBeInTheDocument();
    expect(within(main).getByRole("link", { name: "Change phone" }).getAttribute("href")).toBe(`/${DEMO}/phones`);
    expect(within(main).getByRole("heading", { level: 2, name: "Fits your Demo phone A2" })).toBeInTheDocument();
    expect(within(main).getByText("Index · 6 items")).toBeInTheDocument();
    expect(within(main).getAllByText("Fits your phone").length).toBe(4);
    expect(within(main).getAllByText("Fits all USB-C phones").length).toBe(3);
    expect(within(main).getByText("Works with any Bluetooth phone")).toBeInTheDocument();
    expect(within(main).getByText("Save R49")).toBeInTheDocument();
    expect(within(main).getByText("Know when new cases land")).toBeInTheDocument();
    const menu = view.getByRole("navigation", { name: "Primary" });
    expect([...menu.querySelectorAll("a")].map((a) => a.textContent)).toEqual(["Categories", "Charging", "My phones"]);
  });

  it("shows only what fits another phone, and says so", async () => {
    window.localStorage.setItem(phonesKey(DEMO), JSON.stringify({ phones: [{ model: "Demo phone B7", label: "Your phone" }], current: "Demo phone B7" }));
    const view = await inStore(DEMO, StoreHomePage(p(DEMO)));
    const main = view.container.querySelector("main")!;
    expect(within(main).getByText("Index · 4 items")).toBeInTheDocument();
    expect(within(main).queryByText("Soft silicone case")).toBeNull();
    expect(within(main).getByRole("heading", { level: 2, name: "Fits your Demo phone B7" })).toBeInTheDocument();
  });

  it("puts the Shopping for bar over All categories", async () => {
    const view = await inStore(DEMO, StoreCategoriesPage(p(DEMO)));
    const bar = view.getByRole("region", { name: "Your phone" });
    expect(within(bar).getByText("Shopping for")).toBeInTheDocument();
    expect(within(bar).getByText("Demo phone A2")).toBeInTheDocument();
    expect(view.getByRole("heading", { level: 1 }).textContent).toBe("All categories");
  });

  it("draws Charging with its chips, the fit box, the phone's Filter words and the fit lines", async () => {
    const charging = await prisma.storeCategory.findFirstOrThrow({ where: { store: { slug: DEMO }, name: "Charging" } });
    const view = await inStore(DEMO, StoreCategoryPage({ params: Promise.resolve({ store: DEMO, category: charging.id }), searchParams: Promise.resolve({}) }));
    const main = view.container.querySelector("main")!;
    expect(within(main).getByText("Category · 3 items")).toBeInTheDocument();
    expect(within(main).getByText("Everything here fits your phone")).toBeInTheDocument();
    expect(within(main).getByText("Chargers and cables fit any USB-C phone. In Cases and Screen guards you only see the ones made for Demo phone A2.")).toBeInTheDocument();
    expect(within(main).getAllByText("Fits Demo phone A2").length).toBeGreaterThan(0);
    expect(within(main).getByText("Showing what fits your phone")).toBeInTheDocument();
    expect(within(main).getAllByText("Fits all USB-C phones")).toHaveLength(3);
  });

  it("leaves out a case that doesn't fit the phone on its category page", async () => {
    window.localStorage.setItem(phonesKey(DEMO), JSON.stringify({ phones: [{ model: "Demo phone B7", label: "Your phone" }], current: "Demo phone B7" }));
    const cases = await prisma.storeCategory.findFirstOrThrow({ where: { store: { slug: DEMO }, name: "Cases" } });
    const view = await inStore(DEMO, StoreCategoryPage({ params: Promise.resolve({ store: DEMO, category: cases.id }), searchParams: Promise.resolve({}) }));
    expect(within(view.container.querySelector("main")!).getByText("Nothing matches")).toBeInTheDocument();
  });
});

describe("PH-product", () => {
  const add = vi.fn(async () => {});
  async function page(product: string) {
    const node = (await ProductPage({ params: Promise.resolve({ store: DEMO, product }) })) as ReactNode;
    await act(async () => {
      render(<CartContext.Provider value={{ add, openDrawer: vi.fn() } as never}>{node}</CartContext.Provider>);
    });
  }

  it("draws the bar, the Your phone fieldset, the fit box, the swatches and the rows", async () => {
    window.localStorage.setItem(phonesKey(DEMO), JSON.stringify({ phones: [{ model: "Demo phone A2", label: "Your phone" }, { model: "Demo phone B7", label: "Thandi's phone" }], current: "Demo phone A2" }));
    await page("soft-silicone-case");
    expect(screen.getByRole("region", { name: "Your phone" })).toBeInTheDocument();
    expect(screen.getByText((_, el) => el?.tagName === "SPAN" && el.textContent === "Categories / Cases / Soft silicone case")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Soft silicone case");
    const group = screen.getByRole("group", { name: "Your phone" });
    expect(within(group).getAllByRole("radio").map((r) => r.closest("label")?.textContent)).toEqual([
      "radio_button_checkedDemo phone A2Saved on this device",
      "radio_button_uncheckedDemo phone B7Saved as Thandi's phone",
    ]);
    expect(within(group).getByRole("link", { name: "Add another phone" }).getAttribute("href")).toBe(`/${DEMO}/phones`);
    expect(screen.getByText("Fits your Demo phone A2")).toBeInTheDocument();
    expect(screen.getByText("Cut-outs match its buttons, camera and charging port.")).toBeInTheDocument();
    expect(screen.getByText("Colour: Burnt orange")).toBeInTheDocument();
    expect(screen.getByText("Delivery R65, free over R500")).toBeInTheDocument();
    for (const h of ["Phones it fits", "Details", "Returns"]) expect(screen.getByRole("button", { name: new RegExp(h) })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Demo phone A2 Plus").nextSibling?.textContent).toBe("No, see the Plus case");
    expect(screen.getByText("Drop tested").nextSibling?.textContent).toBe("Up to 1.8 m");
    expect(screen.getByText("Goes with it")).toBeInTheDocument();
    expect(screen.getByText("Charge it too")).toBeInTheDocument();
    // Picking the other phone: the box says it doesn't fit (an undrawn stand-in).
    await act(async () => {
      fireEvent.click(within(group).getAllByRole("radio")[1]);
    });
    expect(screen.getByText("Doesn’t fit your Demo phone B7")).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(within(group).getAllByRole("radio")[0]);
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Add to bag/ }));
    });
    expect(add).toHaveBeenCalledWith({ productId: CASE, size: "|Burnt orange", qty: 1 });
    expect(readPrefs(DEMO)[`${CASE}||Burnt orange`]).toEqual({ ifSoldOut: "swap", remind: false, phone: "Demo phone A2" });
  });

  it("asks for no phone on a product for any phone", async () => {
    await page("wireless-earbuds-with-case");
    expect(screen.queryByRole("group", { name: "Your phone" })).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Add to bag/ }));
    });
    expect(readPrefs(DEMO)).toEqual({});
  });

  it("offers to add a phone when none is saved", async () => {
    await show(<PhonePick setup={{ slug: shop.slug, models: ["Test phone 1"], isDemo: false }} fits={["Test phone 1"]} onPhone={() => {}} />);
    expect(screen.getByRole("link", { name: "Add your phone" })).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
    cleanup();
    await show(<PhoneBar setup={{ slug: shop.slug, models: ["Test phone 1"], isDemo: false }} />);
    expect(screen.getByText("No phone yet")).toBeInTheDocument();
  });
});

describe("PH-phones", () => {
  it("lists the saved phones, adds one from the store's list and shops for it", async () => {
    window.localStorage.setItem(phonesKey(DEMO), JSON.stringify({ phones: [{ model: "Demo phone A2", label: "Your phone" }, { model: "Demo phone B7", label: "Thandi's phone" }], current: "Demo phone A2" }));
    const view = await inStore(DEMO, StorePhonesPage(p(DEMO)));
    const main = view.container.querySelector("main")!;
    expect(within(main).getByText("Fits my phone")).toBeInTheDocument();
    expect(within(main).getByRole("heading", { level: 1 }).textContent).toBe("My phones");
    expect(within(main).getByText("Saved on this device")).toBeInTheDocument();
    expect(within(main).getByText("Shopping for")).toBeInTheDocument();
    expect(within(main).getByText("Thandi's phone")).toBeInTheDocument();
    expect(within(main).getByText("Only kept on this device")).toBeInTheDocument();
    expect(within(main).getByText("Fits your Demo phone A2")).toBeInTheDocument();
    expect(within(main).getAllByText("Fits your phone").length).toBe(4);
    const charging = await prisma.storeCategory.findFirstOrThrow({ where: { store: { slug: DEMO }, name: "Charging" } });
    expect(within(main).getByRole("link", { name: /Shop for Demo phone A2/ }).getAttribute("href")).toBe(`/${DEMO}/categories/${charging.id}`);
    await act(async () => {
      fireEvent.click(within(main).getByRole("button", { name: "Use this phone" }));
    });
    expect(readPhones(DEMO, MODELS, true).current).toBe("Demo phone B7");
    expect(within(main).getByRole("link", { name: /Shop for Demo phone B7/ })).toBeInTheDocument();
    const box = within(main).getByPlaceholderText("Type the make and model…");
    await act(async () => {
      fireEvent.change(box, { target: { value: "plus" } });
    });
    await act(async () => {
      fireEvent.click(within(main).getByRole("button", { name: "Demo phone A2 Plus" }));
    });
    expect(readPhones(DEMO, MODELS, true)).toMatchObject({ current: "Demo phone A2 Plus" });
    expect(readPhones(DEMO, MODELS, true).phones).toHaveLength(3);
  });

  it("is only on a phone accessories store", async () => {
    let error = "";
    try {
      await StorePhonesPage(p("kgosi-demo-pet-supplies"));
    } catch (e) {
      error = String((e as { digest?: string }).digest);
    }
    expect(error).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
  });
});

describe("PH-bag and checkout", () => {
  it("gives each line its phones on the server, and draws the fit line and the phone", async () => {
    const r = (await checkBagAction(DEMO, [{ productId: CASE, size: "|Burnt orange", qty: 1 }, { productId: CHARGER, size: "|White", qty: 1 }], [{ productId: EARBUDS, size: "" }]))!;
    expect(r.rows.map((x) => [x.name, x.kicker, x.fits, x.fitNote])).toEqual([
      ["Soft silicone case", "Burnt orange", ["Demo phone A2"], ""],
      ["20 W USB-C wall charger", "White", [], "Fits all USB-C phones"],
    ]);
    expect(r.saved[0]).toMatchObject({ name: "Wireless earbuds with case", available: 5 });
    expect(r.eachLine).toBe(false);
    const check = async (): Promise<BagCheck> => r;
    window.localStorage.setItem(`kgosi-cart:${DEMO}`, JSON.stringify([{ productId: CASE, size: "|Burnt orange", qty: 1 }, { productId: CHARGER, size: "|White", qty: 1 }]));
    window.localStorage.setItem(`kgosi-saved:${DEMO}`, JSON.stringify([{ productId: EARBUDS, size: "" }]));
    window.localStorage.setItem(`kgosi-line-prefs:${DEMO}`, JSON.stringify({ [`${CASE}||Burnt orange`]: { ifSoldOut: "swap", remind: false, phone: "Demo phone A2" } }));
    await act(async () => {
      render(<GroceryBag slug={DEMO} check={check} startWith={[]} showRecipes={false} timeLabel="Delivery" />);
    });
    await act(async () => {
      await new Promise((res) => setTimeout(res, 120));
    });
    const rows = screen.getAllByTestId("bag-row");
    expect(within(rows[0]).getByText("Burnt orange · Demo phone A2")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Fits your Demo phone A2")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Fits all USB-C phones")).toBeInTheDocument();
    expect(within(screen.getByTestId("bag-saved")).getByText(/· Only 5 left$/)).toBeInTheDocument();
  });

  it("keeps the line's phone only when the product is made for it", async () => {
    const placed = await placeOrder(shop.slug, {
      ...shopperIn,
      lines: [{ productId: ids.kase, size: "|Black", qty: 1 }, { productId: ids.cable, size: "", qty: 1 }],
      prefs: { [`${ids.kase}||Black`]: { ifSoldOut: "leave", remind: true, phone: "Test phone 1" }, [`${ids.cable}|`]: { ifSoldOut: "swap", remind: false, phone: "Test phone 1" } },
    });
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    const order = await prisma.storeOrder.findUniqueOrThrow({ where: { reference: placed.reference }, include: { lines: { orderBy: { unitCents: "desc" } } } });
    expect(order).toMatchObject({ status: "pending_payment", paidAt: null, subtotalCents: 24900 + 14900 });
    expect(order.lines.map((l) => [l.colour, l.phone, l.ifSoldOut, l.remind])).toEqual([
      ["Black", "Test phone 1", "", false],
      ["", "", "", false],
    ]);
    const wrong = await placeOrder(shop.slug, { ...shopperIn, lines: [{ productId: ids.kase, size: "|Black", qty: 1 }], prefs: { [`${ids.kase}||Black`]: { ifSoldOut: "swap", remind: false, phone: "Test phone 2" } } });
    expect(wrong.ok).toBe(true);
    if (!wrong.ok) return;
    expect((await prisma.storeOrderLine.findFirstOrThrow({ where: { order: { reference: wrong.reference } } })).phone).toBe("");
  });

  it("takes a colour's own stock when the order is paid, and a cancel gives it back", async () => {
    const tone = await prisma.storeProduct.create({
      data: {
        storeId: shop.id, slug: `tone-${SUFFIX}`, name: "Two-tone case", priceCents: 10000, stock: 20, fits: ["Test phone 1"],
        colours: { create: [{ name: "Red", hex: "#AA3322", stock: 4, sortOrder: 0 }, { name: "Grey", hex: "#888888", sortOrder: 1 }] },
      },
    });
    const placed = await placeOrder(shop.slug, { ...shopperIn, lines: [{ productId: tone.id, size: "|Red", qty: 3 }, { productId: tone.id, size: "|Grey", qty: 2 }] });
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    const order = await prisma.storeOrder.findUniqueOrThrow({ where: { reference: placed.reference }, include: { lines: true } });
    expect(await markOrderPaid(order, { payfastPaymentId: "1" })).toBe(true);
    const colours = async () => Object.fromEntries((await prisma.storeProductColour.findMany({ where: { productId: tone.id } })).map((c) => [c.name, c.stock]));
    expect(await colours()).toEqual({ Red: 1, Grey: null });
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: tone.id } })).stock).toBe(15);
    // A second paid order for more than is left takes the colour to 0, never below.
    const more = await prisma.storeOrder.create({
      data: { reference: `T${SUFFIX}X`, storeId: shop.id, status: "pending_payment", name: "A", email: "a@example.com", phone: "0820000000", address: "x", subtotalCents: 1, totalCents: 1,
        lines: { create: [{ productId: tone.id, name: "Two-tone case", size: "", colour: "Red", unitCents: 1, qty: 2 }] } },
      include: { lines: true },
    });
    expect(await markOrderPaid(more, {})).toBe(true);
    expect((await colours()).Red).toBe(0);
    // The cancel's refund goes back through the store's PayFast first (stubbed, never reached;
    // PayFast's sandbox has no refunds, so live mode for this one call).
    await prisma.storeOrder.update({ where: { reference: placed.reference }, data: { payfastPaymentId: "pf-1" } });
    process.env.PAYFAST_MODE = "live";
    vi.stubGlobal("fetch", vi.fn(async () => ({ status: 200, json: async () => ({ status: "success" }) })));
    try {
      expect(await cancelOrder(shop.id, placed.reference, "stock", "u-owner")).toMatchObject({ ok: true });
    } finally {
      vi.unstubAllGlobals();
      process.env.PAYFAST_MODE = "sandbox";
    }
    expect(await colours()).toEqual({ Red: 3, Grey: null });
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: tone.id } })).stock).toBe(18);
  });

  it("adds up one colour's quantities across sizes before checking its stock", async () => {
    const sized = await prisma.storeProduct.create({
      data: {
        storeId: shop.id, slug: `sized-${SUFFIX}`, name: "Strap", priceCents: 5000, stock: 20,
        sizes: { create: [{ label: "S", stock: 10, sortOrder: 0 }, { label: "L", stock: 10, sortOrder: 1 }] },
        colours: { create: [{ name: "Blue", hex: "#2244AA", stock: 3 }, { name: "Green", hex: "#22AA44", stock: 0 }] },
      },
    });
    expect(await placeOrder(shop.slug, { ...shopperIn, lines: [{ productId: sized.id, size: "S|Blue", qty: 2 }, { productId: sized.id, size: "L|Blue", qty: 2 }] })).toEqual({
      ok: false, error: "Only 3 of Strap in Blue left. Please change the quantity.",
    });
    expect(await placeOrder(shop.slug, { ...shopperIn, lines: [{ productId: sized.id, size: "S|Green", qty: 1 }] })).toEqual({ ok: false, error: "Strap in Green is sold out." });
    expect(await placeOrder(shop.slug, { ...shopperIn, lines: [{ productId: sized.id, size: "S|Blue", qty: 2 }, { productId: sized.id, size: "L|Blue", qty: 1 }] })).toMatchObject({ ok: true });
  });

  it("refuses a phone the case isn't made for", async () => {
    const placed = await placeOrder(shop.slug, { ...shopperIn, lines: [{ productId: ids.kase, size: "|Black", qty: 1 }], prefs: { [`${ids.kase}||Black`]: { ifSoldOut: "swap", remind: false, phone: "Not a real phone" } } });
    expect(placed.ok).toBe(true);
    if (!placed.ok) return;
    expect((await prisma.storeOrderLine.findFirstOrThrow({ where: { order: { reference: placed.reference } } })).phone).toBe("");
  });

  it("serves the bag page with the Delivery row label", async () => {
    const { default: CartPage } = await import("@/app/[store]/cart/page");
    const node = (await CartPage(p(DEMO))) as React.ReactElement<{ timeLabel: string; buyAgainHref: string | null }>;
    expect(node.props).toMatchObject({ timeLabel: "Delivery", buyAgainHref: null });
  });
});
