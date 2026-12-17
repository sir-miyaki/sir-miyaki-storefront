// Shopper checkout: prices, stock and store come from the database only.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { prisma } from "@/lib/db";
import { placeOrder, parseLinesField } from "@/lib/shop/checkout";
import { isReference, newReference, REFERENCE_RE } from "@/lib/shop/reference";
import { sanitizeCart } from "@/lib/shop/cart";
import { facebookUrl, inkOn, instagramUrl, safeHex, safeImageSrc, themeStyle, whatsappDigits } from "@/lib/shop/theme";
import { loadStore } from "@/lib/shop/store";

const suffix = randomBytes(4).toString("hex");
const ENV_KEYS = ["PAYFAST_MODE", "PAYFAST_MERCHANT_ID", "PAYFAST_MERCHANT_KEY", "PAYFAST_PASSPHRASE"] as const;
const savedEnv: Record<string, string | undefined> = {};
const storeIds: string[] = [];

let shop: { id: string; slug: string };
let other: { id: string; slug: string };
let closed: { id: string; slug: string };
let held: { id: string; slug: string };
let hat: { id: string };
let mug: { id: string };
let hidden: { id: string };
let scarce: { id: string };
let foreign: { id: string };

async function makeStore(name: string, opts: { status?: string; subStatus?: string; deliveryCents?: number } = {}) {
  const store = await prisma.store.create({
    data: {
      slug: `sf-${name}-${suffix}`,
      name: `Storefront test ${name}`,
      status: opts.status ?? "open",
      deliveryCents: opts.deliveryCents ?? 0,
      subscription: { create: { plan: "starter", status: opts.subStatus ?? "trialing", amountCents: 57500 } },
    },
  });
  storeIds.push(store.id);
  return store;
}

const goodInput = (lines: unknown) => ({
  name: "Thandi Mokoena",
  email: "thandi@example.com",
  phone: "082 123 4567",
  address: "12 Example Street\nJohannesburg",
  lines,
});

beforeAll(async () => {
  for (const k of ENV_KEYS) savedEnv[k] = process.env[k];
  process.env.PAYFAST_MODE = "sandbox";
  process.env.PAYFAST_MERCHANT_ID = "10000100";
  process.env.PAYFAST_MERCHANT_KEY = "46f0cd694581a";
  process.env.PAYFAST_PASSPHRASE = "test-passphrase";

  shop = await makeStore("shop", { deliveryCents: 9500 });
  other = await makeStore("other");
  closed = await makeStore("closed", { subStatus: "pending_card" });
  held = await makeStore("held", { status: "on_hold" });
  hat = await prisma.storeProduct.create({ data: { storeId: shop.id, slug: "hat", name: "Hat", priceCents: 25000, stock: 10 } });
  mug = await prisma.storeProduct.create({
    data: { storeId: shop.id, slug: "mug", name: "Mug", priceCents: 12050, compareAtCents: 15000, stock: 5 },
  });
  hidden = await prisma.storeProduct.create({
    data: { storeId: shop.id, slug: "hidden", name: "Hidden", priceCents: 100, stock: 5, active: false },
  });
  scarce = await prisma.storeProduct.create({ data: { storeId: shop.id, slug: "scarce", name: "Scarce", priceCents: 500, stock: 1 } });
  foreign = await prisma.storeProduct.create({ data: { storeId: other.id, slug: "hat", name: "Other hat", priceCents: 1, stock: 9 } });
  await prisma.storeProduct.create({ data: { storeId: closed.id, slug: "hat", name: "Closed hat", priceCents: 100, stock: 9 } });
});

afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
  for (const k of ENV_KEYS) {
    if (savedEnv[k] === undefined) delete process.env[k];
    else process.env[k] = savedEnv[k];
  }
});

describe("checkout", () => {
  it("prices from the database and ignores a tampered price", async () => {
    const result = await placeOrder(
      shop.slug,
      goodInput([
        { productId: hat.id, qty: 2, priceCents: 1, unitCents: 1 },
        { productId: mug.id, qty: 1, priceCents: 1 },
      ]),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.reference).toMatch(REFERENCE_RE);
    expect(result.totalCents).toBe(2 * 25000 + 12050 + 9500);
    const order = await prisma.storeOrder.findUniqueOrThrow({ where: { reference: result.reference }, include: { lines: true } });
    expect(order.storeId).toBe(shop.id);
    expect(order.status).toBe("pending_payment");
    expect(order.subtotalCents).toBe(62050);
    expect(order.deliveryCents).toBe(9500);
    expect(order.totalCents).toBe(71550);
    expect(order.lines.map((l) => [l.name, l.unitCents, l.qty]).sort()).toEqual([
      ["Hat", 25000, 2],
      ["Mug", 12050, 1],
    ]);
    // Stock is only taken when PayFast confirms payment.
    expect((await prisma.storeProduct.findUniqueOrThrow({ where: { id: hat.id } })).stock).toBe(10);
  });

  it("rejects another store's product id", async () => {
    const result = await placeOrder(shop.slug, goodInput([{ productId: foreign.id, qty: 1 }]));
    expect(result.ok).toBe(false);
    const mixed = await placeOrder(shop.slug, goodInput([{ productId: hat.id, qty: 1 }, { productId: foreign.id, qty: 1 }]));
    expect(mixed.ok).toBe(false);
  });

  it("rejects unknown and inactive products", async () => {
    expect((await placeOrder(shop.slug, goodInput([{ productId: hidden.id, qty: 1 }]))).ok).toBe(false);
    expect((await placeOrder(shop.slug, goodInput([{ productId: "nope123", qty: 1 }]))).ok).toBe(false);
  });

  it("rejects a stock shortfall", async () => {
    const result = await placeOrder(shop.slug, goodInput([{ productId: scarce.id, qty: 2 }]));
    expect(result).toMatchObject({ ok: false });
    if (!result.ok) expect(result.error).toMatch(/Only 1/);
  });

  it("enforces quantity and line limits", async () => {
    for (const qty of [0, -1, 21, 1.5]) {
      expect((await placeOrder(shop.slug, goodInput([{ productId: hat.id, qty }]))).ok).toBe(false);
    }
    // Repeated ids are merged before the per-item limit applies.
    const repeated = Array.from({ length: 3 }, () => ({ productId: hat.id, qty: 8 }));
    expect((await placeOrder(shop.slug, goodInput(repeated))).ok).toBe(false);
    const many = Array.from({ length: 51 }, (_, i) => ({ productId: `id${i}`, qty: 1 }));
    expect((await placeOrder(shop.slug, goodInput(many))).ok).toBe(false);
    expect((await placeOrder(shop.slug, goodInput([]))).ok).toBe(false);
    expect((await placeOrder(shop.slug, goodInput(null))).ok).toBe(false);
  });

  it("validates the shopper's details", async () => {
    const line = [{ productId: hat.id, qty: 1 }];
    const bad = [
      { ...goodInput(line), name: "" },
      { ...goodInput(line), name: "x".repeat(121) },
      { ...goodInput(line), email: "not-an-email" },
      { ...goodInput(line), phone: "<script>" },
      { ...goodInput(line), phone: "1".repeat(21) },
      { ...goodInput(line), address: "" },
      { ...goodInput(line), address: "x".repeat(501) },
    ];
    for (const input of bad) {
      const r = await placeOrder(shop.slug, input);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.fieldErrors).toBeTruthy();
    }
  });

  it("refuses stores that aren't taking orders", async () => {
    const closedProduct = await prisma.storeProduct.findFirstOrThrow({ where: { storeId: closed.id } });
    const r1 = await placeOrder(closed.slug, goodInput([{ productId: closedProduct.id, qty: 1 }]));
    expect(r1).toMatchObject({ ok: false, error: "This store isn't taking orders yet." });
    expect((await placeOrder(held.slug, goodInput([{ productId: hat.id, qty: 1 }]))).ok).toBe(false);
    expect((await placeOrder("api", goodInput([{ productId: hat.id, qty: 1 }]))).ok).toBe(false);
    expect((await placeOrder(`missing-${suffix}`, goodInput([{ productId: hat.id, qty: 1 }]))).ok).toBe(false);

    process.env.PAYFAST_MODE = "off";
    try {
      const r = await placeOrder(shop.slug, goodInput([{ productId: hat.id, qty: 1 }]));
      expect(r).toMatchObject({ ok: false, error: "This store isn't taking orders yet." });
    } finally {
      process.env.PAYFAST_MODE = "sandbox";
    }
    expect(await prisma.storeOrder.count({ where: { storeId: { in: [closed.id, held.id] } } })).toBe(0);
  });

  it("parses the hidden cart field defensively", () => {
    expect(parseLinesField('[{"productId":"a1","qty":2}]')).toEqual([{ productId: "a1", qty: 2 }]);
    expect(parseLinesField("not json")).toBeNull();
    expect(parseLinesField(123)).toBeNull();
    expect(parseLinesField("[" + " ".repeat(10_001) + "]")).toBeNull();
  });
});

describe("references", () => {
  it("are KG- plus 10 unambiguous characters", () => {
    for (let i = 0; i < 200; i++) {
      const ref = newReference();
      expect(ref).toMatch(/^KG-[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$/);
      expect(isReference(ref)).toBe(true);
    }
    expect(isReference("KG-0000000000")).toBe(false);
    expect(isReference("KG-ABCDEFGHJ")).toBe(false);
  });
});

describe("storefront helpers", () => {
  it("loads stores by valid, non-reserved slugs only", async () => {
    expect(await loadStore("cart")).toBeNull();
    expect(await loadStore("dashboard")).toBeNull();
    expect(await loadStore("../etc")).toBeNull();
    expect((await loadStore(shop.slug))?.id).toBe(shop.id);
  });

  it("validates theme colours and falls back to Bone and Forest", () => {
    expect(safeHex("#abcdef", "#000000")).toBe("#abcdef");
    expect(safeHex("red;background:url(x)", "#1F4D3A")).toBe("#1F4D3A");
    const style = themeStyle({ colorPrimary: "bad", colorAccent: null, colorBackground: "#FFFFFF", fontPairing: "mono" }) as Record<
      string,
      string
    >;
    expect(style["--sf-primary"]).toBe("#1F4D3A");
    expect(style["--sf-accent"]).toBe("#B8954F");
    expect(style["--sf-bg"]).toBe("#FFFFFF");
    expect(style["--sf-heading-font"]).toContain("--font-jetbrains-mono");
    expect(inkOn("#FFFFFF")).not.toBe(inkOn("#000000"));
  });

  it("builds only safe links", () => {
    expect(whatsappDigits("082 123 4567")).toBe("27821234567");
    expect(whatsappDigits("+27 82 123 4567")).toBe("27821234567");
    expect(whatsappDigits("abc")).toBeNull();
    expect(instagramUrl("@my.brand")).toBe("https://www.instagram.com/my.brand");
    expect(instagramUrl("https://evil.example/x")).toBeNull();
    expect(instagramUrl("javascript:alert(1)")).toBeNull();
    expect(facebookUrl("https://www.facebook.com/mybrand")).toBe("https://www.facebook.com/mybrand");
    expect(safeImageSrc("http://example.com/a.jpg")).toBeNull();
    expect(safeImageSrc("//evil.example/a.jpg")).toBeNull();
    expect(safeImageSrc("https://cdn.example.com/a.jpg")).toBe("https://cdn.example.com/a.jpg");
    expect(safeImageSrc("/demo/a.jpg")).toBe("/demo/a.jpg");
  });

  it("cleans a stored cart", () => {
    expect(
      sanitizeCart([
        { productId: "a", qty: 2 },
        { productId: "a", qty: 30 },
        { productId: "b", qty: 0 },
        { productId: "<x>", qty: 1 },
        { productId: "c", qty: 1, priceCents: 1 },
        "junk",
      ]),
    ).toEqual([
      { productId: "a", size: "", qty: 20 },
      { productId: "c", size: "", qty: 1 },
    ]);
    expect(sanitizeCart({})).toEqual([]);
    // Each size of a product is its own line; a bad size is dropped.
    expect(
      sanitizeCart([
        { productId: "a", size: "M", qty: 1 },
        { productId: "a", size: "M", qty: 2 },
        { productId: "a", size: " M ", qty: 2 },
        { productId: "a", size: "L", qty: 1 },
        { productId: "a", size: "<b>", qty: 1 },
        { productId: "a", size: 5, qty: 1 },
      ]),
    ).toEqual([
      { productId: "a", size: "M", qty: 3 },
      { productId: "a", size: "L", qty: 1 },
    ]);
  });
});
