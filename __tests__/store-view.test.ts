// How a store's products, cart and browse state feed the original shop's
// components (lib/shop/view, lib/shop/browse) and how an owner's colours sit
// over the original tokens (brandStyle). Pure functions: no database.
import { describe, expect, it } from "vitest";
import {
  LOW_STOCK_AT,
  PLACEHOLDER_IMAGE,
  availableFor,
  cartState,
  categoryLabel,
  galleryOf,
  productHref,
  resolveLines,
  storeAccordions,
  storeAnnouncement,
  storeCategories,
  toSMProduct,
  type ViewProduct,
} from "@/lib/shop/view";
import {
  DEFAULT_BROWSE,
  PRICE_STEP_CENTS,
  applyBrowse,
  browseFilterCount,
  browseToQuery,
  matchesQuery,
  parseBrowse,
  priceBounds,
  sizeOptionsOf,
} from "@/lib/shop/browse";
import { DEFAULT_COLORS, brandStyle } from "@/lib/shop/theme";
import { formatRand } from "@/lib/plans";

const base: ViewProduct = {
  id: "p1",
  slug: "grid tee",
  name: "Grid Tee",
  priceCents: 45000,
  compareAtCents: null,
  imageUrl: "https://img.example.test/tee.jpg",
  hoverImageUrl: null,
  galleryUrls: [],
  tag: "",
  category: "Tops",
  stock: 20,
  createdAt: new Date("2026-01-02T00:00:00Z"),
  sizes: [],
};
const make = (over: Partial<ViewProduct>): ViewProduct => ({ ...base, ...over });

describe("toSMProduct", () => {
  it("keeps prices in cents and fills the original card's fields", () => {
    expect(toSMProduct(base)).toEqual({
      id: "p1",
      slug: "grid tee",
      name: "Grid Tee",
      collection: "Tops",
      cat: "Tops",
      price: 45000,
      image: "https://img.example.test/tee.jpg",
      createdAt: "2026-01-02T00:00:00.000Z",
      cents: true,
    });
  });

  it("marks a sale, an owner's label, low stock, sold out and sizes in stock", () => {
    const sale = toSMProduct(make({ compareAtCents: 50000, hoverImageUrl: "https://img.example.test/b.jpg", createdAt: "2026-02-01" }));
    expect(sale).toMatchObject({ compareAt: 50000, tag: "Sale", tagTone: "voltage", hoverImage: "https://img.example.test/b.jpg", createdAt: "2026-02-01" });
    // A was-price that isn't higher is not a sale.
    expect(toSMProduct(make({ compareAtCents: 45000 })).compareAt).toBeUndefined();
    expect(toSMProduct(make({ tag: " New ", compareAtCents: 50000 }))).toMatchObject({ tag: "New", tagTone: "voltage" });
    expect(toSMProduct(make({ stock: LOW_STOCK_AT })).lowStock).toBe(LOW_STOCK_AT);
    expect(toSMProduct(make({ stock: LOW_STOCK_AT + 1 })).lowStock).toBeUndefined();
    expect(toSMProduct(make({ stock: 0 })).soldOut).toBe(true);
    const sized = toSMProduct(make({ sizes: [{ label: "S", stock: 0 }, { label: "M", stock: 2 }] }));
    expect(sized.sizes).toEqual(["M"]);
  });

  it("never shows an unsafe photo, and files products without a category under Other", () => {
    const p = toSMProduct(make({ imageUrl: "javascript:alert(1)", hoverImageUrl: "http://x.test/a.jpg", category: "  " }));
    expect(p.image).toBe(PLACEHOLDER_IMAGE);
    expect(p.hoverImage).toBeUndefined();
    expect(p.cat).toBe("Other");
    expect(categoryLabel(" Hats ")).toBe("Hats");
  });
});

describe("links, categories and gallery", () => {
  it("encodes product links", () => {
    expect(productHref("shop", "grid tee")).toBe("/shop/p/grid%20tee");
  });

  it("lists All first, then categories in first-seen order", () => {
    expect(storeCategories([{ category: "Tops" }, { category: "" }, { category: "Tops" }, { category: "Hats" }])).toEqual([
      { value: "all", label: "All" },
      { value: "Tops", label: "Tops" },
      { value: "Other", label: "Other" },
      { value: "Hats", label: "Hats" },
    ]);
  });

  it("builds the gallery from the main, second and more photos, once each", () => {
    expect(
      galleryOf({
        imageUrl: "https://img.example.test/a.jpg",
        hoverImageUrl: "https://img.example.test/b.jpg",
        galleryUrls: ["https://img.example.test/a.jpg", "javascript:x", "https://img.example.test/c.jpg"],
      }),
    ).toEqual(["https://img.example.test/a.jpg", "https://img.example.test/b.jpg", "https://img.example.test/c.jpg"]);
    expect(galleryOf({ imageUrl: null, hoverImageUrl: null, galleryUrls: [] })).toEqual([PLACEHOLDER_IMAGE]);
  });
});

describe("cart lines", () => {
  const hat = make({ id: "hat", name: "Hat", priceCents: 12500, stock: 3, imageUrl: null });
  const tee = make({ id: "tee", sizes: [{ label: "S", stock: 0 }, { label: "M", stock: 4 }] });

  it("knows how many can be bought, per size", () => {
    expect(availableFor(hat, "")).toBe(3);
    expect(availableFor(hat, "M")).toBe(0);
    expect(availableFor(make({ stock: -2 }), "")).toBe(0);
    expect(availableFor(tee, "M")).toBe(4);
    expect(availableFor(tee, "S")).toBe(0);
    expect(availableFor(tee, "XL")).toBe(0);
  });

  it("drops lines for products that are gone or sizes they don't have", () => {
    const resolved = resolveLines(
      [
        { productId: "hat", size: "", qty: 2 },
        { productId: "hat", size: "M", qty: 1 },
        { productId: "tee", size: "M", qty: 1 },
        { productId: "tee", size: "", qty: 1 },
        { productId: "tee", size: "XL", qty: 1 },
        { productId: "gone", size: "", qty: 1 },
      ],
      [hat, tee],
    );
    expect(resolved.map((r) => [r.product.id, r.line.size, r.available])).toEqual([
      ["hat", "", 3],
      ["tee", "M", 4],
    ]);
  });

  it("totals in cents, with delivery only when there is something to deliver", () => {
    const resolved = resolveLines(
      [
        { productId: "hat", size: "", qty: 2 },
        { productId: "tee", size: "M", qty: 1 },
      ],
      [hat, tee],
    );
    expect(cartState(resolved, 4000)).toEqual({
      lines: [
        { id: "hat|", productId: "hat", name: "Hat", size: "", qty: 2, price: 12500, image: PLACEHOLDER_IMAGE },
        { id: "tee|M", productId: "tee", name: "Grid Tee", size: "M", qty: 1, price: 45000, image: "https://img.example.test/tee.jpg" },
      ],
      subtotal: 70000,
      shipping: 4000,
      total: 74000,
    });
    expect(cartState([], 4000)).toEqual({ lines: [], subtotal: 0, shipping: 0, total: 0 });
    expect(cartState(resolved, -5).shipping).toBe(0);
  });
});

describe("store copy", () => {
  it("puts the demo notice and delivery in one announcement line", () => {
    // The Grocery template's demo drawings draw this bar, with no delivery in it.
    for (const kind of ["Grocery", "Home decor", "Pet supplies", "Phone accessories", "Handmade gifts", "Kids' toys"]) {
      expect(storeAnnouncement({ isDemo: true, kind, deliveryCents: 4000, freeDeliveryFromCents: 50000 } as Parameters<typeof storeAnnouncement>[0], formatRand), kind).toBe(
        "Demo store · PayFast test mode, nothing is charged",
      );
    }
    // The older demo stores keep the bar their approved pictures show.
    for (const kind of ["Streetwear", "Beauty", "Bakery"]) {
      expect(storeAnnouncement({ isDemo: true, kind, deliveryCents: 9500, freeDeliveryFromCents: 150000 }, formatRand), kind).toBe(
        "Kgosi demo store · Orders use PayFast's test mode and nothing is charged · Delivery R95, free from R1,500",
      );
    }
    expect(storeAnnouncement({ isDemo: false, deliveryCents: 0 }, formatRand)).toBe("Free delivery");
    // Free delivery from an amount (approved 28 Dec).
    expect(storeAnnouncement({ isDemo: false, deliveryCents: 9500, freeDeliveryFromCents: 150000 }, formatRand)).toBe("Delivery R95, free from R1,500");
    expect(storeAnnouncement({ isDemo: false, deliveryCents: 9500, freeDeliveryFromCents: null }, formatRand)).toBe("Delivery R95");
  });

  it("writes the product page rows from the store's own settings", () => {
    const rows = storeAccordions({ deliveryCents: 9950, contactEmail: "hi@example.test", whatsapp: "082 123 4567" });
    expect(rows.map((r) => r.h)).toEqual(["Delivery", "Payment", "Questions"]);
    expect(rows[0].b).toBe("Delivery is R99.50 on every order.");
    expect(rows[1].b).toMatch(/never to this store/);
    expect(rows[2].b).toBe("Ask the store anything: email hi@example.test or WhatsApp +27821234567.");
    // With Free delivery from set (approved 28 Dec), from the store's own amounts.
    expect(storeAccordions({ deliveryCents: 9500, freeDeliveryFromCents: 150000, contactEmail: null, whatsapp: null })[0].b).toBe(
      "Delivery is R95, free on orders of R1,500 or more.",
    );
    expect(storeAccordions({ deliveryCents: 9500, freeDeliveryFromCents: null, contactEmail: null, whatsapp: null })[0].b).toBe("Delivery is R95 on every order.");
    expect(storeAccordions({ deliveryCents: 0, freeDeliveryFromCents: 150000, contactEmail: null, whatsapp: null })[0].b).toBe("Delivery is free.");
    const free = storeAccordions({ deliveryCents: 0, contactEmail: "bad email", whatsapp: null });
    expect(free[0].b).toBe("Delivery is free.");
    expect(free[2].b).toBe("Ask the store anything using the links at the bottom of the page.");
    expect(storeAccordions({ deliveryCents: 0, contactEmail: "hi@example.test", whatsapp: null })[2].b).toBe(
      "Ask the store anything: email hi@example.test.",
    );
    expect(storeAccordions({ deliveryCents: 0, contactEmail: null, whatsapp: "0821234567" })[2].b).toBe(
      "Ask the store anything: WhatsApp +27821234567.",
    );
  });
});

describe("browse state", () => {
  const items = [
    toSMProduct(make({ id: "a", name: "Grid Tee", priceCents: 45000, category: "Tops", createdAt: "2026-01-01T00:00:00Z", sizes: [{ label: "M", stock: 1 }] })),
    toSMProduct(make({ id: "b", name: "Atlas Cargo", priceCents: 120000, category: "Bottoms", createdAt: "2026-03-01T00:00:00Z", stock: 0, sizes: [{ label: "32", stock: 0 }] })),
    toSMProduct(make({ id: "c", name: "Beanie", priceCents: 39000, category: "Hats", createdAt: "", sizes: [] })),
  ];

  it("reads and writes the URL, ignoring what the store doesn't have", () => {
    const s = parseBrowse("?q=tee&category=Tops&avail=instock,bogus&size=M,L&max=50000&sort=low&view=list", ["Tops"]);
    expect(s).toEqual({ q: "tee", cat: "Tops", avail: ["instock"], sizes: ["M", "L"], maxPrice: 50000, sort: "low", view: "list" });
    expect(browseToQuery(s)).toBe("?q=tee&category=Tops&avail=instock&size=M%2CL&max=50000&sort=low&view=list");
    expect(parseBrowse(new URLSearchParams("category=Shoes&max=-1&sort=cheap&view=table"), ["Tops"])).toEqual(DEFAULT_BROWSE);
    expect(parseBrowse("?max=1.5", []).maxPrice).toBe(0);
    expect(browseToQuery(DEFAULT_BROWSE)).toBe("");
    expect(browseToQuery({ ...DEFAULT_BROWSE, q: "  " })).toBe("");
  });

  it("searches names and categories", () => {
    expect(matchesQuery(items[0], "")).toBe(true);
    expect(matchesQuery(items[0], "grid TOPS")).toBe(true);
    expect(matchesQuery(items[0], "grid hats")).toBe(false);
  });

  it("filters and sorts like the original shop, keeping the store's order for Featured", () => {
    const ids = (over: Partial<typeof DEFAULT_BROWSE>) => applyBrowse(items, { ...DEFAULT_BROWSE, ...over }).map((p) => p.id);
    expect(ids({})).toEqual(["a", "b", "c"]);
    expect(ids({ q: "beanie" })).toEqual(["c"]);
    expect(ids({ cat: "Bottoms" })).toEqual(["b"]);
    expect(ids({ avail: ["instock"] })).toEqual(["a", "c"]);
    expect(ids({ avail: ["soldout"] })).toEqual(["b"]);
    expect(ids({ sizes: ["M"] })).toEqual(["a"]);
    expect(ids({ maxPrice: 45000 })).toEqual(["a", "c"]);
    expect(ids({ sort: "low" })).toEqual(["c", "a", "b"]);
    expect(ids({ sort: "high" })).toEqual(["b", "a", "c"]);
    expect(ids({ sort: "name" })).toEqual(["b", "c", "a"]);
    expect(ids({ sort: "newest" })).toEqual(["b", "a", "c"]);
  });

  it("counts filters, offers sizes in picker order and rounds price bounds to R10", () => {
    expect(browseFilterCount({ ...DEFAULT_BROWSE, q: "x", cat: "Tops", avail: ["instock"], sizes: ["M", "L"], maxPrice: 1 })).toBe(4);
    expect(sizeOptionsOf(items, ["XL"])).toEqual(["M", "XL"]);
    expect(priceBounds(items)).toEqual({ min: 39000, max: 120000 });
    expect(priceBounds([{ price: 45050 }])).toEqual({ min: 45000, max: 46000 });
    expect(priceBounds([{ price: 45000 }])).toEqual({ min: 45000, max: 45000 + PRICE_STEP_CENTS });
    expect(priceBounds([])).toEqual({ min: 0, max: PRICE_STEP_CENTS });
  });
});

describe("brandStyle", () => {
  const colors = (colorPrimary: string | null, colorAccent: string | null, colorBackground: string | null) => ({
    colorPrimary,
    colorAccent,
    colorBackground,
    fontPairing: "classic",
  });

  it("changes nothing for the default colours, so a store looks exactly like the original shop", () => {
    expect(brandStyle(colors(DEFAULT_COLORS.primary, DEFAULT_COLORS.accent, DEFAULT_COLORS.background))).toEqual({});
    expect(brandStyle(colors(DEFAULT_COLORS.primary.toLowerCase(), null, "not a colour"))).toEqual({});
  });

  it("puts an owner's own colours over the tokens, with readable text on the primary", () => {
    expect(brandStyle(colors("#123456", "#654321", "#FFFFFF"))).toEqual({
      "--primary": "#123456",
      "--fg-on-primary": "#FAF7F1",
      "--accent": "#654321",
      "--bg-page": "#FFFFFF",
    });
    expect(brandStyle(colors("#F5E663", null, null))["--fg-on-primary" as never]).toBe("#1B1F1C");
  });

  it("ignores a dark page colour, since the design is drawn for a light page", () => {
    expect(brandStyle(colors(null, null, "#101010"))).toEqual({});
  });
});
