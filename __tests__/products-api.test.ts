/**
 * Spec 0004 — Products API (Backend).
 *
 * Adversarial acceptance suite for the two catalogue endpoints:
 *   GET /api/products?category=&sort=&maxPrice=&inStock=  → Product[]  (no variants)
 *   GET /api/products/:id                                 → Product (with variants[]); 404 if missing
 *
 * Drives the route handlers directly (imports the GET exports and invokes them
 * with a NextRequest / params promise), asserting status + JSON body shape
 * against BACKEND.md §1/§2 and the §3 business rules. Runs against the seeded
 * TEST DB (sir_miyaki_test: 11 products p1–p9 + p9a/p9b, 51 variants, p4 all-zero soldOut,
 * p3 on sale price 690 < compareAt 890). Test files only — never edits impl.
 *
 * Source-of-truth cross-checks (read-only):
 *   designs/components/data.jsx   — SM_CONFIG.api paths, categoryOf, filterProducts
 *   BACKEND.md §1 (Product/Variant), §2 (contract), §3 (rules 1/3/4/5)
 *   prisma/seed.ts                — seeded catalogue values
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { GET as listProducts } from "@/app/api/products/route";
import { GET as getProduct } from "@/app/api/products/[id]/route";

// ── Helpers to invoke the route handlers directly ─────────────────────────────
function listReq(query = ""): NextRequest {
  return new NextRequest(`http://test.local/api/products${query}`);
}

async function callList(query = "") {
  const res = await listProducts(listReq(query));
  const body = await res.json();
  return { status: res.status, body };
}

async function callDetail(id: string) {
  const res = await getProduct(new Request(`http://test.local/api/products/${id}`), {
    params: Promise.resolve({ id }),
  });
  const body = await res.json();
  return { status: res.status, body };
}

// Canonical seed expectations (transcribed from prisma/seed.ts → the contract).
const ALL_IDS = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9", "p9a", "p9b"];
const CAT: Record<string, string> = {
  p1: "drop002", p2: "core", p3: "core", p4: "drop002", p5: "core",
  p6: "access", p7: "core", p8: "access", p9: "drop002", p9a: "core", p9b: "access",
};
const PRICE: Record<string, number> = {
  p1: 1850, p2: 1490, p3: 690, p4: 2950, p5: 1290, p6: 390, p7: 2290, p8: 450, p9: 990,
  p9a: 1690, p9b: 790,
};
const DROP002_IDS = ["p1", "p4", "p9"];
const CORE_IDS = ["p2", "p3", "p5", "p7", "p9a"];
const ACCESS_IDS = ["p6", "p8", "p9b"];

const DB_URL = process.env.DATABASE_URL || "";

beforeAll(async () => {
  if (!/sir_miyaki_test/.test(DB_URL)) {
    throw new Error(
      `Refusing to run: DATABASE_URL must target the test DB (sir_miyaki_test). Got: ${DB_URL}`,
    );
  }
  await prisma.$connect();
});

afterAll(async () => {
  await prisma.$disconnect();
});

// ─────────────────────────────────────────────────────────────────────────────
// AC1 — list returns all 11 seeded products with the correct shape (no variants);
//        category filter narrows correctly, counts consistent with categoryOf.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC1 — list returns 11 products; category filter narrows correctly", () => {
  it("GET /api/products → 200 with exactly 11 products", async () => {
    const { status, body } = await callList();
    expect(status).toBe(200);
    expect(Array.isArray(body)).toBe(true);
    expect(body).toHaveLength(11);
    expect(body.map((p: { id: string }) => p.id).sort()).toEqual([...ALL_IDS]);
  });

  it("each list item matches the §1 Product shape with money as integers", async () => {
    const { body } = await callList();
    for (const p of body) {
      expect(typeof p.id).toBe("string");
      expect(typeof p.name).toBe("string");
      expect(typeof p.collection).toBe("string");
      expect(["drop002", "core", "access"]).toContain(p.cat);
      expect(Number.isInteger(p.price)).toBe(true); // integer ZAR (rule §1)
      expect(typeof p.image).toBe("string");
      expect(typeof p.soldOut).toBe("boolean");
    }
  });

  it("list items DO NOT carry the variants[] key (card data only — PDP carries variants)", async () => {
    const { body } = await callList();
    for (const p of body) {
      expect(p).not.toHaveProperty("variants");
    }
  });

  it("?category=drop002 returns only the 3 drop002 products (p1,p4,p9)", async () => {
    const { status, body } = await callList("?category=drop002");
    expect(status).toBe(200);
    expect(body.map((p: { id: string }) => p.id).sort()).toEqual([...DROP002_IDS]);
  });

  it("?category=core returns only the 5 core products (p2,p3,p5,p7,p9a)", async () => {
    const { body } = await callList("?category=core");
    expect(body.map((p: { id: string }) => p.id).sort()).toEqual([...CORE_IDS]);
  });

  it("?category=access returns only the 3 accessories (p6,p8,p9b)", async () => {
    const { body } = await callList("?category=access");
    expect(body.map((p: { id: string }) => p.id).sort()).toEqual([...ACCESS_IDS]);
  });

  it("?category=all returns the full 11 (mirrors filterProducts 'all' passthrough)", async () => {
    const { body } = await callList("?category=all");
    expect(body).toHaveLength(11);
  });

  it("category counts are consistent with categoryOf (3 + 5 + 3 = 11, no overlap)", async () => {
    const drop = (await callList("?category=drop002")).body.map((p: { id: string }) => p.id);
    const core = (await callList("?category=core")).body.map((p: { id: string }) => p.id);
    const access = (await callList("?category=access")).body.map((p: { id: string }) => p.id);
    expect(drop.length + core.length + access.length).toBe(11);
    // mutually exclusive buckets
    const union = new Set([...drop, ...core, ...access]);
    expect(union.size).toBe(11);
    // each product's bucket matches the canonical categoryOf
    const all = (await callList()).body;
    for (const p of all) expect(p.cat).toBe(CAT[p.id]);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC2 — sort, maxPrice, inStock filters work server-side.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC2 — sort / maxPrice / inStock applied server-side", () => {
  it("sort=low orders by ascending price", async () => {
    const { body } = await callList("?sort=low");
    const prices = body.map((p: { price: number }) => p.price);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    expect(prices[0]).toBe(390); // p6 cheapest
  });

  it("sort=high orders by descending price", async () => {
    const { body } = await callList("?sort=high");
    const prices = body.map((p: { price: number }) => p.price);
    expect(prices).toEqual([...prices].sort((a, b) => b - a));
    expect(prices[0]).toBe(2950); // p4 dearest
  });

  it("sort=name orders alphabetically by name", async () => {
    const { body } = await callList("?sort=name");
    const names = body.map((p: { name: string }) => p.name);
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b)));
  });

  it("sort=featured returns deterministic catalogue (seed) order p1..p9, p9a, p9b", async () => {
    const { body } = await callList("?sort=featured");
    expect(body.map((p: { id: string }) => p.id)).toEqual([...ALL_IDS]);
  });

  it("maxPrice boundary is INCLUSIVE — maxPrice=690 includes p3 (=690), excludes higher", async () => {
    const { body } = await callList("?maxPrice=690");
    const ids = body.map((p: { id: string }) => p.id);
    expect(ids).toContain("p3"); // exactly at the ceiling → included
    for (const p of body) expect(p.price).toBeLessThanOrEqual(690);
    // p6 (390) + p8 (450) + p3 (690) are the only ≤690
    expect(ids.sort()).toEqual(["p3", "p6", "p8"]);
  });

  it("maxPrice=1490 includes p2 (=1490) at the boundary, excludes p1 (1850)", async () => {
    const { body } = await callList("?maxPrice=1490");
    const ids = body.map((p: { id: string }) => p.id);
    expect(ids).toContain("p2");
    expect(ids).not.toContain("p1");
  });

  it("inStock=true excludes the sold-out product p4", async () => {
    const { body } = await callList("?inStock=true");
    const ids = body.map((p: { id: string }) => p.id);
    expect(ids).not.toContain("p4");
    expect(body).toHaveLength(10);
    for (const p of body) expect(p.soldOut).toBe(false);
  });

  it("sort=newest puts the most recently added products first", async () => {
    const { status, body } = await callList("?sort=newest");
    expect(status).toBe(200);
    const times = body.map((p: { createdAt: string }) => Date.parse(p.createdAt));
    expect(times.every((t: number) => Number.isFinite(t))).toBe(true);
    expect(times).toEqual([...times].sort((x, y) => y - x));
    // The two newest demo products (added Dec 2026) lead the list.
    expect(body.slice(0, 2).map((p: { id: string }) => p.id)).toEqual(["p9b", "p9a"]);
  });

  it("list items carry their product type and the sizes still in stock", async () => {
    const { body } = await callList();
    const byId = Object.fromEntries(body.map((p: { id: string }) => [p.id, p]));
    expect(byId.p3.type).toBe("tees");
    expect(byId.p9a.type).toBe("sneakers");
    expect(byId.p9b.type).toBe("bags");
    // p1: XS5 S2 M8 L0 XL3 → L is out of stock.
    expect(byId.p1.sizes).toEqual(["XS", "S", "M", "XL"]);
    // Sneaker: UK 10 is out of stock; shoe sizes sort by number.
    expect(byId.p9a.sizes).toEqual(["UK 6", "UK 7", "UK 8", "UK 9"]);
    expect(byId.p9b.sizes).toEqual(["One size"]);
    // Sold-out p4 has no sizes on offer.
    expect(byId.p4.sizes).toEqual([]);
  });

  it("without inStock the sold-out p4 is still listed (no implicit filtering)", async () => {
    const { body } = await callList();
    expect(body.map((p: { id: string }) => p.id)).toContain("p4");
  });

  it("filters compose: category=drop002 & inStock=true drops the sold-out p4", async () => {
    const { body } = await callList("?category=drop002&inStock=true");
    const ids = body.map((p: { id: string }) => p.id).sort();
    expect(ids).toEqual(["p1", "p9"]); // p4 (drop002, soldOut) excluded
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC3 — detail endpoint includes variants[]; p4 reports soldOut + zero stock;
//        404 for unknown id.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC3 — detail returns variants[]; soldOut recomputed; 404 unknown", () => {
  it("GET /api/products/p1 → 200 with full Product + variants[] (id/size/stock/sku)", async () => {
    const { status, body } = await callDetail("p1");
    expect(status).toBe(200);
    expect(body.id).toBe("p1");
    expect(Array.isArray(body.variants)).toBe(true);
    expect(body.variants).toHaveLength(5);
    for (const v of body.variants) {
      expect(typeof v.id).toBe("string");
      expect(typeof v.size).toBe("string");
      expect(Number.isInteger(v.stock)).toBe(true);
      expect(typeof v.sku).toBe("string");
    }
    // per-size stock from SM_SIZES (XS5 S2 M8 L0 XL3)
    const bySize = Object.fromEntries(body.variants.map((v: { size: string; stock: number }) => [v.size, v.stock]));
    expect(bySize).toEqual({ XS: 5, S: 2, M: 8, L: 0, XL: 3 });
  });

  it("detail variant sizes cover XS–XL", async () => {
    const { body } = await callDetail("p2");
    expect(body.variants.map((v: { size: string }) => v.size).sort()).toEqual(["L", "M", "S", "XL", "XS"]);
  });

  it("sold-out product p4 reports soldOut=true with every variant at stock 0", async () => {
    const { status, body } = await callDetail("p4");
    expect(status).toBe(200);
    expect(body.soldOut).toBe(true);
    expect(body.variants).toHaveLength(5);
    for (const v of body.variants) expect(v.stock).toBe(0);
    expect(body.variants.reduce((s: number, v: { stock: number }) => s + v.stock, 0)).toBe(0);
  });

  it("an in-stock product (p1) reports soldOut=false (recomputed from variants)", async () => {
    const { body } = await callDetail("p1");
    expect(body.soldOut).toBe(false);
  });

  it("GET /api/products/nope → 404 with the standard error envelope NOT_FOUND", async () => {
    const { status, body } = await callDetail("nope");
    expect(status).toBe(404);
    expect(body).toHaveProperty("error");
    expect(body.error.code).toBe("NOT_FOUND");
    expect(typeof body.error.message).toBe("string");
    expect(body).not.toHaveProperty("id");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC4 — response shapes match BACKEND.md §1 (money integers); sale product
//        exposes both price + compareAt for strike-through (rule §5).
// ─────────────────────────────────────────────────────────────────────────────
describe("AC4 — §1 shapes, integer money, sale exposes price + compareAt", () => {
  it("every product price is an integer ZAR matching the seed", async () => {
    const { body } = await callList();
    for (const p of body) {
      expect(Number.isInteger(p.price)).toBe(true);
      expect(p.price).toBe(PRICE[p.id]);
    }
  });

  it("sale product p3 exposes BOTH price (690) and compareAt (890) so the UI can strike-through (rule §5)", async () => {
    const detail = await callDetail("p3");
    expect(detail.body.price).toBe(690);
    expect(detail.body.compareAt).toBe(890);
    expect(detail.body.compareAt).toBeGreaterThan(detail.body.price);
    expect(detail.body.tag).toBe("Sale");

    // and the list shape carries the same sale fields
    const inList = (await callList()).body.find((p: { id: string }) => p.id === "p3");
    expect(inList.price).toBe(690);
    expect(inList.compareAt).toBe(890);
  });

  it("non-sale product has compareAt null (no false sale signal)", async () => {
    const { body } = await callDetail("p2");
    expect(body.compareAt).toBeNull();
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Verify plan / negative paths — invalid query → 400 VALIDATION (Zod).
// ─────────────────────────────────────────────────────────────────────────────
describe("Negative — invalid query string → 400 VALIDATION", () => {
  it("unknown category value → 400 with code VALIDATION + details", async () => {
    const { status, body } = await callList("?category=bogus");
    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION");
    expect(body.error).toHaveProperty("details");
  });

  it("unknown sort value → 400 VALIDATION", async () => {
    const { status, body } = await callList("?sort=cheapest");
    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION");
  });

  it("non-numeric maxPrice → 400 VALIDATION", async () => {
    const { status, body } = await callList("?maxPrice=lots");
    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION");
  });

  it("negative / zero maxPrice → 400 VALIDATION (positive int only)", async () => {
    expect((await callList("?maxPrice=-5")).status).toBe(400);
    expect((await callList("?maxPrice=0")).status).toBe(400);
  });

  it("valid edge inputs still pass (empty query, inStock=false)", async () => {
    expect((await callList("")).status).toBe(200);
    expect((await callList("?inStock=false")).status).toBe(200);
    // inStock=false should not exclude sold-out p4
    expect((await callList("?inStock=false")).body.map((p: { id: string }) => p.id)).toContain("p4");
  });
});
