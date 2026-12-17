/**
 * Spec 0003 — Seed data (Foundation).
 *
 * Adversarial acceptance suite proving `prisma/seed.ts` fills every table
 * idempotently from the prototype's mock catalogue (BACKEND.md §4), reshaped to
 * the schema (flat SM_SIZES → per-Variant stock; drops get totalPieces; articles
 * get a body placeholder; one demo customer for account dev).
 *
 * All ported values are cross-checked against the READ-ONLY source of truth:
 *   designs/components/storefront.jsx  — SM_PRODUCTS (p1–p6), SM_SIZES
 *   designs/components/collection.jsx  — SM_CATALOGUE (p7–p9)
 *   designs/components/drops.jsx       — SM_DROPS (d001/d002/d003)
 *   designs/components/journal.jsx     — SM_ARTICLES (j1–j5)
 *   designs/components/checkout.jsx    — DELIVERY_OPTS (→ lib/delivery.ts)
 *   designs/components/legal.jsx       — SM_POLICIES (→ lib/policies.ts)
 *
 * The seed is RUN inside this suite (twice, to prove idempotency) against the
 * test DB. DATABASE_URL must point at sir_miyaki_test with the migration
 * already deployed. Test files only — never edits implementation.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { prisma } from "@/lib/db";
import { DELIVERY_OPTS } from "@/lib/delivery";
import { SM_POLICIES } from "@/lib/policies";

const root = path.resolve(__dirname, "..");

/** Run `npm run db:seed` (prisma db seed) against whatever DATABASE_URL is set. */
function runSeed() {
  execFileSync("npm", ["run", "db:seed"], {
    cwd: root,
    env: { ...process.env },
    stdio: "pipe",
  });
}

// ── Expected ported values, transcribed verbatim from the source .jsx files ──
// (These are the contract the seed must satisfy — NOT read back from the seed.)
const EXPECTED_SIZES = [
  { size: "XS", stock: 5 },
  { size: "S", stock: 2 },
  { size: "M", stock: 8 },
  { size: "L", stock: 0 },
  { size: "XL", stock: 3 },
];

const EXPECTED_PRODUCTS: Record<
  string,
  { name: string; collection: string; price: number; compareAt?: number; lowStock?: number; soldOut?: boolean; cat: string }
> = {
  p1: { name: "Shadow Cell Hoodie", collection: "Drop 002 · Shadow Cell", price: 1850, lowStock: 4, cat: "drop002" },
  p2: { name: "Ronin Cargo Pant", collection: "Core", price: 1490, cat: "core" },
  p3: { name: "Meridian Tee — Bone", collection: "Core", price: 690, compareAt: 890, cat: "core" },
  p4: { name: "Cell Division Jacket", collection: "Drop 002 · Shadow Cell", price: 2950, soldOut: true, cat: "drop002" },
  p5: { name: "Static Crew Knit", collection: "Core", price: 1290, cat: "core" },
  p6: { name: "Grid Beanie", collection: "Accessories", price: 390, lowStock: 2, cat: "access" },
  p7: { name: "Ronin Shell Jacket", collection: "Core", price: 2290, cat: "core" },
  p8: { name: "Cell Cap — Bone", collection: "Accessories", price: 450, cat: "access" },
  p9: { name: "Shadow Cell Short", collection: "Drop 002 · Shadow Cell", price: 990, lowStock: 3, cat: "drop002" },
};

const EXPECTED_DROPS = {
  d001: { n: "001", title: "First Cut", status: "soldout", target: null },
  d002: { n: "002", title: "Shadow Cell", status: "live", target: null },
  d003: { n: "003", title: "Concrete Bloom", status: "upcoming" }, // has a target
};

// `category` here is the Prisma client enum MEMBER name. The prototype's display
// value "Drop 002" (with a space) is the DB column value, which the schema maps
// via `Drop002 @map("Drop 002")` — the verbatim-persistence is asserted separately
// against the raw column below.
const EXPECTED_ARTICLES: Record<string, { title: string; author: string; category: string; feature: boolean }> = {
  j1: { title: "Dyeing in the dark: how Shadow Cell got its colour", author: "Tshepo Seleke", category: "Process", feature: true },
  j2: { title: "On restraint — a studio talk", author: "Studio", category: "People", feature: false },
  j3: { title: "Shadow Cell, shot at 5am", author: "Studio", category: "Drop002", feature: false },
  j4: { title: "The 480gsm question", author: "Tshepo Seleke", category: "Process", feature: false },
  j5: { title: "Streetwear after the hype", author: "Guest — N. Dlamini", category: "Culture", feature: false },
};

const PRODUCT_IDS = Object.keys(EXPECTED_PRODUCTS);

// Demo products added Dec 2026 so the shop has footwear and bags. They carry
// their own size runs (shoe sizes / one size), not SM_SIZES.
const NEW_PRODUCTS: Record<
  string,
  { name: string; cat: string; price: number; type: string; sizes: { size: string; stock: number }[] }
> = {
  p9a: {
    name: "Court Low Sneaker",
    cat: "core",
    price: 1690,
    type: "sneakers",
    sizes: [
      { size: "UK 6", stock: 3 },
      { size: "UK 7", stock: 5 },
      { size: "UK 8", stock: 6 },
      { size: "UK 9", stock: 4 },
      { size: "UK 10", stock: 0 },
    ],
  },
  p9b: {
    name: "Canvas Carry Tote",
    cat: "access",
    price: 790,
    type: "bags",
    sizes: [{ size: "One size", stock: 12 }],
  },
};
const ALL_PRODUCT_IDS = [...PRODUCT_IDS, ...Object.keys(NEW_PRODUCTS)];
const EXPECTED_TYPES: Record<string, string> = {
  p1: "hoodies", p2: "pants", p3: "tees", p4: "jackets", p5: "hoodies",
  p6: "hats", p7: "jackets", p8: "hats", p9: "shorts", p9a: "sneakers", p9b: "bags",
};
const DROP_IDS = Object.keys(EXPECTED_DROPS);
const ARTICLE_IDS = Object.keys(EXPECTED_ARTICLES);

// Guard against accidentally running against the dev DB.
const DB_URL = process.env.DATABASE_URL || "";

beforeAll(async () => {
  if (!/sir_miyaki_test/.test(DB_URL)) {
    throw new Error(
      `Refusing to seed: DATABASE_URL must target the test DB (sir_miyaki_test). Got: ${DB_URL}`,
    );
  }
  // Run the seed ONCE so the catalogue assertions have data to verify.
  runSeed();
  await prisma.$connect();
}, 120_000);

afterAll(async () => {
  await prisma.$disconnect();
});

// ─────────────────────────────────────────────────────────────────────────────
// AC1 — 11 products, each with size variants; sold-out + low-stock states match.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC1 — 11 products with size variants; sold-out + low-stock match the prototype", () => {
  it("seeds exactly 11 products: the prototype ids p1–p9 plus p9a and p9b", async () => {
    const products = await prisma.product.findMany({ select: { id: true } });
    const ids = products.map((p) => p.id).sort();
    expect(products).toHaveLength(11);
    expect(ids).toEqual([...ALL_PRODUCT_IDS].sort());
  });

  it.each(Object.keys(NEW_PRODUCTS))("new product %s has its fields and its own size run", async (id) => {
    const exp = NEW_PRODUCTS[id];
    const p = await prisma.product.findUnique({ where: { id }, include: { variants: true } });
    expect(p, `product ${id} missing`).not.toBeNull();
    expect(p!.name).toBe(exp.name);
    expect(p!.cat).toBe(exp.cat);
    expect(p!.price).toBe(exp.price);
    expect(p!.type).toBe(exp.type);
    const bySize = Object.fromEntries(p!.variants.map((v) => [v.size, v.stock]));
    expect(bySize).toEqual(Object.fromEntries(exp.sizes.map((s) => [s.size, s.stock])));
  });

  it("every product has a shop type and an added date", async () => {
    const products = await prisma.product.findMany({ select: { id: true, type: true, createdAt: true } });
    for (const p of products) {
      expect(p.type, p.id).toBe(EXPECTED_TYPES[p.id]);
      expect(p.createdAt).toBeInstanceOf(Date);
    }
  });

  it.each(PRODUCT_IDS)("product %s has the ported fields (name/collection/price/cat)", async (id) => {
    const exp = EXPECTED_PRODUCTS[id];
    const p = await prisma.product.findUnique({ where: { id } });
    expect(p, `product ${id} missing`).not.toBeNull();
    expect(p!.name).toBe(exp.name);
    expect(p!.collection).toBe(exp.collection);
    expect(p!.price).toBe(exp.price);
    expect(p!.cat).toBe(exp.cat);
  });

  it("seeds exactly 51 variants (5 sizes × 9 products + 5 shoe sizes + 1 one-size)", async () => {
    const count = await prisma.variant.count();
    expect(count).toBe(51);
  });

  it.each(PRODUCT_IDS)("product %s has 5 variants reshaped from SM_SIZES (XS–XL)", async (id) => {
    const variants = await prisma.variant.findMany({ where: { productId: id }, orderBy: { id: "asc" } });
    expect(variants).toHaveLength(5);
    const sizes = variants.map((v) => v.size).sort();
    expect(sizes).toEqual(["L", "M", "S", "XL", "XS"]);
  });

  it("non-sold-out products carry the exact per-size stock from SM_SIZES (spot p1, p2, p5)", async () => {
    for (const id of ["p1", "p2", "p5"]) {
      const variants = await prisma.variant.findMany({ where: { productId: id } });
      const bySize = Object.fromEntries(variants.map((v) => [v.size, v.stock]));
      for (const { size, stock } of EXPECTED_SIZES) {
        expect(bySize[size], `${id} size ${size}`).toBe(stock);
      }
    }
  });

  it("sold-out product p4 (Cell Division Jacket) has every variant at stock 0 and soldOut=true", async () => {
    const p4 = await prisma.product.findUnique({ where: { id: "p4" }, include: { variants: true } });
    expect(p4!.soldOut).toBe(true);
    expect(p4!.variants).toHaveLength(5);
    for (const v of p4!.variants) {
      expect(v.stock, `p4 size ${v.size}`).toBe(0);
    }
    expect(p4!.variants.reduce((s, v) => s + v.stock, 0)).toBe(0);
  });

  it("low-stock products carry the prototype lowStock values (p1=4, p6=2, p9=3)", async () => {
    for (const id of ["p1", "p6", "p9"] as const) {
      const p = await prisma.product.findUnique({ where: { id } });
      expect(p!.lowStock, `${id} lowStock`).toBe(EXPECTED_PRODUCTS[id].lowStock);
    }
  });

  it("products without a low-stock flag have lowStock null (p2, p5, p7, p8)", async () => {
    for (const id of ["p2", "p5", "p7", "p8"]) {
      const p = await prisma.product.findUnique({ where: { id } });
      expect(p!.lowStock, `${id} lowStock`).toBeNull();
    }
  });

  it("only p4 is flagged soldOut; the other 8 are not", async () => {
    const soldOut = await prisma.product.findMany({ where: { soldOut: true }, select: { id: true } });
    expect(soldOut.map((p) => p.id)).toEqual(["p4"]);
  });

  it("sale product p3 exposes compareAt (890) > price (690) per business rule §6", async () => {
    const p3 = await prisma.product.findUnique({ where: { id: "p3" } });
    expect(p3!.price).toBe(690);
    expect(p3!.compareAt).toBe(890);
    expect(p3!.compareAt!).toBeGreaterThan(p3!.price);
    expect(p3!.tag).toBe("Sale");
    expect(p3!.tagTone).toBe("voltage");
  });

  it("non-sale products have compareAt null (no false sale tag)", async () => {
    const sale = await prisma.product.findMany({
      where: { compareAt: { not: null } },
      select: { id: true },
    });
    expect(sale.map((p) => p.id)).toEqual(["p3"]);
  });

  it("drop-gated products link to the live Drop 002 (p1, p4, p9 → d002); core/access have no dropId", async () => {
    const drop002 = await prisma.product.findMany({ where: { dropId: "d002" }, select: { id: true } });
    expect(drop002.map((p) => p.id).sort()).toEqual(["p1", "p4", "p9"]);

    for (const id of ["p2", "p3", "p5", "p6", "p7", "p8"]) {
      const p = await prisma.product.findUnique({ where: { id } });
      expect(p!.dropId, `${id} dropId`).toBeNull();
    }
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC2 — 3 drops with correct statuses (d001 soldout, d002 live, d003 upcoming + target).
// ─────────────────────────────────────────────────────────────────────────────
describe("AC2 — 3 drops with correct statuses + target", () => {
  it("seeds exactly 3 drops with ids d001/d002/d003", async () => {
    const drops = await prisma.drop.findMany({ select: { id: true } });
    expect(drops).toHaveLength(3);
    expect(drops.map((d) => d.id).sort()).toEqual([...DROP_IDS].sort());
  });

  it.each(DROP_IDS)("drop %s has the ported number/title/status", async (id) => {
    const exp = (EXPECTED_DROPS as Record<string, { n: string; title: string; status: string }>)[id];
    const d = await prisma.drop.findUnique({ where: { id } });
    expect(d, `drop ${id} missing`).not.toBeNull();
    expect(d!.n).toBe(exp.n);
    expect(d!.title).toBe(exp.title);
    expect(d!.status).toBe(exp.status);
  });

  it("d001 is soldout and d002 is live, with no countdown target", async () => {
    const d001 = await prisma.drop.findUnique({ where: { id: "d001" } });
    const d002 = await prisma.drop.findUnique({ where: { id: "d002" } });
    expect(d001!.status).toBe("soldout");
    expect(d001!.target).toBeNull();
    expect(d002!.status).toBe("live");
    expect(d002!.target).toBeNull();
  });

  it("d003 is upcoming with a future countdown target (31 Mar 2027 16:00 UTC / 18:00 SAST)", async () => {
    const d003 = await prisma.drop.findUnique({ where: { id: "d003" } });
    expect(d003!.status).toBe("upcoming");
    expect(d003!.target).not.toBeNull();
    // 18:00 SAST (UTC+2) == 16:00 UTC on 2027-03-31.
    expect(d003!.target!.toISOString()).toBe("2027-03-31T16:00:00.000Z");
    expect(d003!.totalPieces).toBe(90);
  });

  it("drops carry a totalPieces cap derived from their numbered run (d002=120, d001=80)", async () => {
    const d002 = await prisma.drop.findUnique({ where: { id: "d002" } });
    const d001 = await prisma.drop.findUnique({ where: { id: "d001" } });
    expect(d002!.totalPieces).toBe(120);
    expect(d001!.totalPieces).toBe(80);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC3 — 5 articles seeded (j1–j5, titles/authors/dates/categories verbatim + body).
// ─────────────────────────────────────────────────────────────────────────────
describe("AC3 — 5 articles seeded", () => {
  it("seeds exactly 5 articles with ids j1–j5", async () => {
    const articles = await prisma.article.findMany({ select: { id: true } });
    expect(articles).toHaveLength(5);
    expect(articles.map((a) => a.id).sort()).toEqual([...ARTICLE_IDS].sort());
  });

  it.each(ARTICLE_IDS)("article %s has the verbatim title/author/category", async (id) => {
    const exp = EXPECTED_ARTICLES[id];
    const a = await prisma.article.findUnique({ where: { id } });
    expect(a, `article ${id} missing`).not.toBeNull();
    expect(a!.title).toBe(exp.title);
    expect(a!.author).toBe(exp.author);
    expect(a!.category).toBe(exp.category);
    expect(a!.feature).toBe(exp.feature);
  });

  it("exactly one article is the feature hero (j1)", async () => {
    const feats = await prisma.article.findMany({ where: { feature: true }, select: { id: true } });
    expect(feats.map((a) => a.id)).toEqual(["j1"]);
  });

  it("articles get a non-empty body placeholder (excerpt-only in prototype)", async () => {
    const articles = await prisma.article.findMany();
    for (const a of articles) {
      expect(a.body, `article ${a.id} body`).toBeTruthy();
      expect((a.body ?? "").length).toBeGreaterThan(0);
      expect(a.excerpt, `article ${a.id} excerpt`).toBeTruthy();
    }
  });

  it("j3 persists the prototype's verbatim category value 'Drop 002' in the DB column", async () => {
    // The Prisma client surfaces the enum member name (Drop002); the DB column —
    // the value the frontend filter compares against — must be the verbatim
    // prototype string "Drop 002" (with a space) via the schema @map.
    const rows = await prisma.$queryRawUnsafe<{ category: string }[]>(
      `SELECT category::text AS category FROM "Article" WHERE id = 'j3'`,
    );
    expect(rows[0]?.category).toBe("Drop 002");
  });

  it("article dates are stored as real dates (ISO in DB, formatted on read)", async () => {
    const j1 = await prisma.article.findUnique({ where: { id: "j1" } });
    expect(j1!.date).toBeInstanceOf(Date);
    // 02 Jun 2026 in the prototype.
    expect(j1!.date.toISOString().slice(0, 10)).toBe("2026-06-02");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC4 — Delivery options + policies available to later specs.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC4 — delivery options + policies exported for later specs", () => {
  it("DELIVERY_OPTS exports standard/express/collect with the ported prices (95/180/0)", () => {
    const byId = Object.fromEntries(DELIVERY_OPTS.map((o) => [o.id, o]));
    expect(byId.standard.price).toBe(95);
    expect(byId.standard.label).toBe("Standard — The Courier Guy");
    expect(byId.express.price).toBe(180);
    expect(byId.collect.price).toBe(0);
    expect(DELIVERY_OPTS).toHaveLength(3);
  });

  it("SM_POLICIES exports the legal slugs (shipping/faq/privacy/terms) and aliases returns→shipping", () => {
    expect(SM_POLICIES.shipping).toBeTruthy();
    expect(SM_POLICIES.faq).toBeTruthy();
    expect(SM_POLICIES.privacy).toBeTruthy();
    expect(SM_POLICIES.terms).toBeTruthy();
    expect(SM_POLICIES.returns).toBe(SM_POLICIES.shipping);
    expect(SM_POLICIES.shipping.title).toBe("Shipping & returns");
    expect(SM_POLICIES.shipping.sections.length).toBeGreaterThan(0);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC4b (verify plan) — optional demo customer "Mia Park" for account dev (0020).
// ─────────────────────────────────────────────────────────────────────────────
describe("verify plan — demo customer Mia Park with address + order", () => {
  it("seeds Mia Park with one address and one confirmed order", async () => {
    const mia = await prisma.customer.findFirst({
      where: { name: "Mia Park" },
      include: { addresses: true, orders: { include: { items: true } } },
    });
    expect(mia, "demo customer Mia Park missing").not.toBeNull();
    expect(mia!.addresses.length).toBeGreaterThanOrEqual(1);
    expect(mia!.orders.length).toBeGreaterThanOrEqual(1);
    const order = mia!.orders[0];
    expect(order.status).toBe("confirmed");
    // Sample order: 1× Shadow Cell Hoodie @ R1850 → free standard shipping (≥R1500).
    expect(order.subtotal).toBe(1850);
    expect(order.shipping).toBe(0);
    expect(order.total).toBe(1850);
    expect(order.items.length).toBeGreaterThanOrEqual(1);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC5 — `npm run db:seed` is idempotent (safe to re-run).
// ─────────────────────────────────────────────────────────────────────────────
describe("AC5 — seed is idempotent (re-running produces no duplicates)", () => {
  it("re-running the seed keeps every row count unchanged", async () => {
    // Counts after the first (beforeAll) seed.
    const before = {
      products: await prisma.product.count(),
      variants: await prisma.variant.count(),
      drops: await prisma.drop.count(),
      articles: await prisma.article.count(),
      customers: await prisma.customer.count(),
      addresses: await prisma.address.count(),
      orders: await prisma.order.count(),
      orderLines: await prisma.orderLine.count(),
    };

    // Run it a SECOND time.
    runSeed();

    const after = {
      products: await prisma.product.count(),
      variants: await prisma.variant.count(),
      drops: await prisma.drop.count(),
      articles: await prisma.article.count(),
      customers: await prisma.customer.count(),
      addresses: await prisma.address.count(),
      orders: await prisma.order.count(),
      orderLines: await prisma.orderLine.count(),
    };

    expect(after).toEqual(before);
    // And the canonical catalogue counts are exactly right.
    expect(after.products).toBe(11);
    expect(after.variants).toBe(51);
    expect(after.drops).toBe(3);
    expect(after.articles).toBe(5);
  }, 120_000);

  it("after re-seed, no duplicate ids appear (p4 still single, single feature article)", async () => {
    const p4s = await prisma.product.findMany({ where: { id: "p4" } });
    expect(p4s).toHaveLength(1);
    const features = await prisma.article.findMany({ where: { feature: true } });
    expect(features).toHaveLength(1);
    const mias = await prisma.customer.findMany({ where: { name: "Mia Park" } });
    expect(mias).toHaveLength(1);
    const miaAddrs = await prisma.address.findMany({ where: { customer: { name: "Mia Park" } } });
    expect(miaAddrs).toHaveLength(1);
  });
});
