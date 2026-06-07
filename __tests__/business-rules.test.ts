// Acceptance suite for spec 0011 — Business rules & validation.
// Covers every acceptance criterion + the Test/verify plan with positive and
// negative/edge cases. Pure-function tests (no DB needed). Tests only — never
// edits implementation. See specs/0011-business-rules-and-validation.md.

import { describe, it, expect } from "vitest";

import { formatZAR, CURRENCY, CURRENCY_SYMBOL, LOCALE } from "@/lib/money";
import {
  shippingFor,
  cartTotals,
  deliveryOptionFor,
  FREE_SHIP_THRESHOLD,
  FLAT_SHIPPING,
} from "@/lib/shipping";
import { phaseFor, isPurchasable } from "@/lib/drops";
import {
  validateStock,
  isProductSoldOut,
  variantForSize,
  decrementStock,
} from "@/lib/stock";
import { ok, fail } from "@/lib/http";
import {
  ProductQuerySchema,
  CartLineOpSchema,
  CartQtyPatchSchema,
  CheckoutSchema,
  WaitlistSchema,
  NewsletterSchema,
  AuthSchema,
} from "@/lib/schemas";

// ───────────────────────── AC1: formatZAR ─────────────────────────
// "formatZAR(1850) === 'R1,850'; rejects non-integers."
describe("AC1 — money: formatZAR", () => {
  it("formats 1850 as the documented R1,850 (comma grouping, literal)", () => {
    expect(formatZAR(1850)).toBe("R1,850");
  });

  it("groups large amounts with commas", () => {
    expect(formatZAR(1500)).toBe("R1,500");
    expect(formatZAR(1234567)).toBe("R1,234,567");
  });

  it("formats small / boundary amounts without a separator", () => {
    expect(formatZAR(0)).toBe("R0");
    expect(formatZAR(95)).toBe("R95");
    expect(formatZAR(999)).toBe("R999");
  });

  it("handles negative integers", () => {
    expect(formatZAR(-1850)).toBe("-R1,850");
  });

  it("rejects non-integer (decimal) amounts", () => {
    expect(() => formatZAR(18.5)).toThrow();
    expect(() => formatZAR(1850.01)).toThrow();
  });

  it("rejects NaN / Infinity / non-finite input", () => {
    expect(() => formatZAR(NaN)).toThrow();
    expect(() => formatZAR(Infinity)).toThrow();
    expect(() => formatZAR(-Infinity)).toThrow();
  });

  it("exposes the SM_CONFIG currency constants", () => {
    expect(CURRENCY).toBe("ZAR");
    expect(CURRENCY_SYMBOL).toBe("R");
    expect(LOCALE).toBe("en-ZA");
  });
});

// ───────────────────────── AC2: shippingFor ─────────────────────────
// "shippingFor: 1499→95, 1500→0, express→180, collect→0."
describe("AC2 — shipping: shippingFor thresholds", () => {
  it("exposes the SM_CONFIG thresholds", () => {
    expect(FREE_SHIP_THRESHOLD).toBe(1500);
    expect(FLAT_SHIPPING).toBe(95);
  });

  it("standard below R1500 → R95 (1499 boundary)", () => {
    expect(shippingFor(1499, "standard")).toBe(95);
  });

  it("standard at exactly R1500 → free (0)", () => {
    expect(shippingFor(1500, "standard")).toBe(0);
  });

  it("standard above R1500 → free (0)", () => {
    expect(shippingFor(1501, "standard")).toBe(0);
    expect(shippingFor(5000, "standard")).toBe(0);
  });

  it("standard with R0 subtotal → R95", () => {
    expect(shippingFor(0, "standard")).toBe(95);
  });

  it("express → R180 regardless of subtotal", () => {
    expect(shippingFor(100, "express")).toBe(180);
    expect(shippingFor(2000, "express")).toBe(180);
  });

  it("collect → R0 regardless of subtotal", () => {
    expect(shippingFor(100, "collect")).toBe(0);
    expect(shippingFor(2000, "collect")).toBe(0);
  });

  it("unknown delivery id throws (surfaced as validation error)", () => {
    expect(() => shippingFor(1000, "teleport")).toThrow();
  });

  it("deliveryOptionFor resolves known ids and returns undefined otherwise", () => {
    expect(deliveryOptionFor("express")?.price).toBe(180);
    expect(deliveryOptionFor("nope")).toBeUndefined();
  });
});

// ───────────────────────── AC3: phaseFor / isPurchasable ─────────────────────────
// "phaseFor/isPurchasable reject soldout + upcoming; allow live."
describe("AC3 — drops: phaseFor / isPurchasable", () => {
  it("live drop → phase 'live' and purchasable", () => {
    const product = {};
    const drop = { status: "live" as const };
    expect(phaseFor(product, drop)).toBe("live");
    expect(isPurchasable(product, drop)).toBe(true);
  });

  it("core product with no drop → 'live' and purchasable", () => {
    expect(phaseFor({})).toBe("live");
    expect(isPurchasable({})).toBe(true);
  });

  it("soldout drop → phase 'soldout' and NOT purchasable", () => {
    const drop = { status: "soldout" as const };
    expect(phaseFor({}, drop)).toBe("soldout");
    expect(isPurchasable({}, drop)).toBe(false);
  });

  it("upcoming drop with target → 'teaser' and NOT purchasable", () => {
    const drop = { status: "upcoming" as const, target: Date.now() + 100000 };
    expect(phaseFor({}, drop)).toBe("teaser");
    expect(isPurchasable({}, drop)).toBe(false);
  });

  it("upcoming drop without target → 'notify' and NOT purchasable", () => {
    const drop = { status: "upcoming" as const };
    expect(phaseFor({}, drop)).toBe("notify");
    expect(isPurchasable({}, drop)).toBe(false);
  });

  it("product flagged soldOut → 'soldout' and NOT purchasable even on a live drop", () => {
    const product = { soldOut: true };
    const drop = { status: "live" as const };
    expect(phaseFor(product, drop)).toBe("soldout");
    expect(isPurchasable(product, drop)).toBe(false);
  });
});

// ───────────────────────── AC4: cartTotals recompute ─────────────────────────
// "cartTotals recomputes from DB prices, ignoring client-sent amounts."
describe("AC4 — shipping: cartTotals server-side recompute", () => {
  it("recomputes subtotal/shipping/total from line prices (sub-R1500 → R95)", () => {
    const lines = [
      { price: 500, qty: 2 }, // 1000
      { price: 200, qty: 1 }, // 200
    ];
    expect(cartTotals(lines, "standard")).toEqual({
      subtotal: 1200,
      shipping: 95,
      total: 1295,
    });
  });

  it("free standard shipping once recomputed subtotal reaches R1500", () => {
    const lines = [{ price: 750, qty: 2 }]; // 1500
    expect(cartTotals(lines, "standard")).toEqual({
      subtotal: 1500,
      shipping: 0,
      total: 1500,
    });
  });

  it("express adds R180 on top of subtotal", () => {
    const lines = [{ price: 600, qty: 1 }];
    expect(cartTotals(lines, "express")).toEqual({
      subtotal: 600,
      shipping: 180,
      total: 780,
    });
  });

  it("collect adds R0", () => {
    const lines = [{ price: 600, qty: 1 }];
    expect(cartTotals(lines, "collect")).toEqual({
      subtotal: 600,
      shipping: 0,
      total: 600,
    });
  });

  it("ignores any client-sent price/subtotal/total fields — only price*qty counts", () => {
    // Simulate a malicious client: extra fields claiming a R1 subtotal/total.
    const lines = [
      { price: 1000, qty: 1, subtotal: 1, total: 1, shipping: 0 } as never,
    ];
    const result = cartTotals(lines, "standard");
    expect(result.subtotal).toBe(1000); // recomputed, not the injected 1
    expect(result.shipping).toBe(95);
    expect(result.total).toBe(1095);
  });

  it("empty cart → zero subtotal (standard still R95 flat)", () => {
    expect(cartTotals([], "standard")).toEqual({
      subtotal: 0,
      shipping: 95,
      total: 95,
    });
  });
});

// ─────────── AC5 (part A): standard error shape + ok helper ───────────
// "Standard error shape + Zod schemas exported and used by 0004–0010."
describe("AC5a — http: ok / fail response shape", () => {
  it("ok() returns the data directly with default 200", async () => {
    const res = ok({ id: "p1", name: "Hoodie" });
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ id: "p1", name: "Hoodie" });
  });

  it("ok() honours a custom status (e.g. 201 created)", async () => {
    const res = ok({ ok: true }, 201);
    expect(res.status).toBe(201);
    await expect(res.json()).resolves.toEqual({ ok: true });
  });

  it("fail() returns { error: { code, message } } with the given status", async () => {
    const res = fail("NOT_FOUND", "Product not found", 404);
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toEqual({
      error: { code: "NOT_FOUND", message: "Product not found" },
    });
  });

  it("fail() omits details when not supplied", async () => {
    const res = fail("VALIDATION", "Bad input", 400);
    const body = await res.json();
    expect(body.error).not.toHaveProperty("details");
  });

  it("fail() includes details when supplied", async () => {
    const res = fail("VALIDATION", "Bad input", 400, { field: "email" });
    await expect(res.json()).resolves.toEqual({
      error: { code: "VALIDATION", message: "Bad input", details: { field: "email" } },
    });
  });
});

// ─────────── AC5 (part B): Zod schemas accept valid / reject invalid ───────────
describe("AC5b — schemas: Zod parse / reject", () => {
  describe("ProductQuerySchema", () => {
    it("accepts valid filters and coerces query strings", () => {
      const parsed = ProductQuerySchema.parse({
        category: "core",
        sort: "low",
        maxPrice: "2000",
        inStock: "true",
      });
      expect(parsed.maxPrice).toBe(2000);
      expect(parsed.inStock).toBe(true);
    });

    it("accepts an empty query (all optional)", () => {
      expect(ProductQuerySchema.parse({})).toEqual({});
    });

    it("rejects an unknown category", () => {
      expect(ProductQuerySchema.safeParse({ category: "shoes" }).success).toBe(false);
    });

    it("rejects an unknown sort and non-positive maxPrice", () => {
      expect(ProductQuerySchema.safeParse({ sort: "random" }).success).toBe(false);
      expect(ProductQuerySchema.safeParse({ maxPrice: "-5" }).success).toBe(false);
    });
  });

  describe("CartLineOpSchema", () => {
    it("accepts a valid add op", () => {
      expect(
        CartLineOpSchema.parse({ productId: "p1", size: "M", qty: 1 })
      ).toEqual({ productId: "p1", size: "M", qty: 1 });
    });

    it("rejects empty identity, non-positive / non-integer qty", () => {
      expect(CartLineOpSchema.safeParse({ productId: "", size: "M", qty: 1 }).success).toBe(false);
      expect(CartLineOpSchema.safeParse({ productId: "p1", size: "M", qty: 0 }).success).toBe(false);
      expect(CartLineOpSchema.safeParse({ productId: "p1", size: "M", qty: 1.5 }).success).toBe(false);
    });
  });

  describe("CartQtyPatchSchema", () => {
    it("accepts qty 0 (delete) and positive integers", () => {
      expect(CartQtyPatchSchema.parse({ qty: 0 }).qty).toBe(0);
      expect(CartQtyPatchSchema.parse({ qty: 3 }).qty).toBe(3);
    });

    it("rejects negative / non-integer qty", () => {
      expect(CartQtyPatchSchema.safeParse({ qty: -1 }).success).toBe(false);
      expect(CartQtyPatchSchema.safeParse({ qty: 2.2 }).success).toBe(false);
    });
  });

  describe("CheckoutSchema", () => {
    const validPayload = {
      contact: { email: "mia@example.com", phone: "0821234567" },
      ship: {
        first: "Mia",
        last: "Park",
        addr: "12 Fox St",
        city: "Johannesburg",
        code: "2094",
        province: "Gauteng",
      },
      delivery: "standard",
      items: [{ id: "p1", size: "M", qty: 1 }],
    };

    it("accepts a complete valid payload", () => {
      expect(CheckoutSchema.safeParse(validPayload).success).toBe(true);
    });

    it("rejects an empty items array", () => {
      expect(
        CheckoutSchema.safeParse({ ...validPayload, items: [] }).success
      ).toBe(false);
    });

    it("rejects a bad email and an unknown delivery id", () => {
      expect(
        CheckoutSchema.safeParse({
          ...validPayload,
          contact: { email: "nope", phone: "0821234567" },
        }).success
      ).toBe(false);
      expect(
        CheckoutSchema.safeParse({ ...validPayload, delivery: "teleport" }).success
      ).toBe(false);
    });

    it("rejects a payload missing required ship fields", () => {
      const { addr, ...partialShip } = validPayload.ship;
      void addr;
      expect(
        CheckoutSchema.safeParse({ ...validPayload, ship: partialShip }).success
      ).toBe(false);
    });
  });

  describe("WaitlistSchema (refined)", () => {
    it("accepts email + dropId", () => {
      expect(
        WaitlistSchema.safeParse({ email: "a@b.com", dropId: "d003" }).success
      ).toBe(true);
    });

    it("accepts email + productId", () => {
      expect(
        WaitlistSchema.safeParse({ email: "a@b.com", productId: "p1" }).success
      ).toBe(true);
    });

    it("rejects email alone (needs dropId OR productId)", () => {
      expect(WaitlistSchema.safeParse({ email: "a@b.com" }).success).toBe(false);
    });

    it("rejects an invalid email", () => {
      expect(WaitlistSchema.safeParse({ email: "nope", dropId: "d003" }).success).toBe(false);
    });
  });

  describe("NewsletterSchema", () => {
    it("accepts a valid email", () => {
      expect(NewsletterSchema.safeParse({ email: "a@b.com" }).success).toBe(true);
    });

    it("rejects a missing / invalid email", () => {
      expect(NewsletterSchema.safeParse({}).success).toBe(false);
      expect(NewsletterSchema.safeParse({ email: "nope" }).success).toBe(false);
    });
  });

  describe("AuthSchema", () => {
    it("accepts email + 8+ char password (name optional)", () => {
      expect(
        AuthSchema.safeParse({ email: "a@b.com", password: "supersecret" }).success
      ).toBe(true);
      expect(
        AuthSchema.safeParse({ email: "a@b.com", password: "supersecret", name: "Mia" }).success
      ).toBe(true);
    });

    it("rejects a short password and a bad email", () => {
      expect(AuthSchema.safeParse({ email: "a@b.com", password: "short" }).success).toBe(false);
      expect(AuthSchema.safeParse({ email: "nope", password: "supersecret" }).success).toBe(false);
    });
  });
});

// ───────────── Verify plan: stock validation (per-size, sold-out, short) ─────────────
describe("Verify plan — stock: validateStock + isProductSoldOut", () => {
  const variants = [
    { size: "S", stock: 5 },
    { size: "M", stock: 1 },
    { size: "L", stock: 0 },
  ];

  it("ok when requested qty <= variant stock", () => {
    expect(validateStock({ size: "S", qty: 3 }, variants)).toEqual({
      ok: true,
      available: 3,
      requested: 3,
    });
  });

  it("ok at exactly the available stock boundary", () => {
    expect(validateStock({ size: "M", qty: 1 }, variants)).toMatchObject({
      ok: true,
      available: 1,
      requested: 1,
    });
  });

  it("sold_out when the size has 0 stock", () => {
    expect(validateStock({ size: "L", qty: 1 }, variants)).toEqual({
      ok: false,
      available: 0,
      requested: 1,
      reason: "sold_out",
    });
  });

  it("insufficient when requested exceeds available (echoes available)", () => {
    expect(validateStock({ size: "M", qty: 3 }, variants)).toEqual({
      ok: false,
      available: 1,
      requested: 3,
      reason: "insufficient",
    });
  });

  it("no_variant when the requested size does not exist", () => {
    expect(validateStock({ size: "XXL", qty: 1 }, variants)).toEqual({
      ok: false,
      available: 0,
      requested: 1,
      reason: "no_variant",
    });
  });

  it("isProductSoldOut true only when every size is 0 (all-sizes-zero → soldOut)", () => {
    expect(isProductSoldOut([{ size: "S", stock: 0 }, { size: "M", stock: 0 }])).toBe(true);
    expect(isProductSoldOut(variants)).toBe(false); // S/M still in stock
    expect(isProductSoldOut([])).toBe(true); // no variants → treat as sold out
  });

  it("variantForSize resolves the matching variant or undefined", () => {
    expect(variantForSize(variants, "M")?.stock).toBe(1);
    expect(variantForSize(variants, "ZZ")).toBeUndefined();
  });

  it("decrementStock reduces stock and rejects over-decrement / negatives", () => {
    expect(decrementStock(5, 2)).toBe(3);
    expect(decrementStock(5, 5)).toBe(0);
    expect(() => decrementStock(1, 2)).toThrow();
    expect(() => decrementStock(5, -1)).toThrow();
  });
});
