/**
 * Spec 0002 — Database schema (Foundation).
 *
 * Acceptance suite proving the Prisma schema + initial migration model the full
 * BACKEND.md §1 domain: every interface → a model, money = Int, stock per-Variant,
 * the §1 enums, the "Relationships" FKs, and a generated client that round-trips
 * a row per model against the seeded test DB.
 *
 * Static assertions read prisma/schema.prisma + the migration SQL.
 * Live assertions hit the test DB via lib/db.ts (DATABASE_URL must point at the
 * test database; run with the migration already `prisma migrate deploy`-ed).
 *
 * Test files only — never edits implementation.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

const schema = read("prisma/schema.prisma");
const migDir = path.join(root, "prisma/migrations");
const migration = (() => {
  const dirs = fs
    .readdirSync(migDir)
    .filter((d) => fs.statSync(path.join(migDir, d)).isDirectory());
  return dirs
    .map((d) => read(`prisma/migrations/${d}/migration.sql`))
    .join("\n");
})();

// Helper: extract a model block from the schema source.
function modelBlock(name: string): string {
  const m = schema.match(new RegExp(`model\\s+${name}\\s*\\{([\\s\\S]*?)\\n\\}`));
  return m ? m[1] : "";
}

// ─────────────────────────────────────────────────────────────────────────────
// AC1 — Every §1 interface has a corresponding model; field types match (money = Int).
// ─────────────────────────────────────────────────────────────────────────────
describe("AC1 — every BACKEND.md §1 interface has a model", () => {
  const models = [
    "Product",
    "Variant",
    "Drop",
    "Article",
    "Order",
    "OrderLine",
    "Customer",
    "Address",
    "WaitlistEntry",
    "Newsletter",
  ];
  for (const m of models) {
    it(`schema declares model ${m}`, () => {
      expect(schema).toMatch(new RegExp(`model\\s+${m}\\s*\\{`));
    });
  }

  it("Product carries the §1 fields with correct optionality", () => {
    const b = modelBlock("Product");
    expect(b).toMatch(/\bname\s+String\b/);
    expect(b).toMatch(/\bcollection\s+String\b/);
    expect(b).toMatch(/\bcat\s+Category\b/);
    expect(b).toMatch(/\bimage\s+String\b/);
    expect(b).toMatch(/\bcompareAt\s+Int\?/); // optional
    expect(b).toMatch(/\bhoverImage\s+String\?/);
    expect(b).toMatch(/\btag\s+String\?/);
    expect(b).toMatch(/\btagTone\s+String\?/);
    expect(b).toMatch(/\bsoldOut\s+Boolean\b/);
    expect(b).toMatch(/\bdropId\s+String\?/);
  });

  it("Article has DateTime date + Boolean feature", () => {
    const b = modelBlock("Article");
    expect(b).toMatch(/\bdate\s+DateTime\b/);
    expect(b).toMatch(/\bfeature\s+Boolean\b/);
    expect(b).toMatch(/\bbody\s+String\?/);
  });

  it("Newsletter exists with unique email (footer Join capture)", () => {
    const b = modelBlock("Newsletter");
    expect(b).toMatch(/\bemail\s+String\s+@unique/);
  });
});

describe("AC1 — money fields are Int (integer ZAR)", () => {
  const moneyFields: Array<[string, string[]]> = [
    ["Product", ["price", "compareAt", "lowStock"]],
    ["Variant", ["stock"]],
    ["Order", ["subtotal", "shipping", "total", "deliveryPrice"]],
    ["OrderLine", ["qty", "price"]],
    ["Drop", ["totalPieces"]],
  ];
  for (const [model, fields] of moneyFields) {
    for (const f of fields) {
      it(`${model}.${f} is Int (no decimals)`, () => {
        const b = modelBlock(model);
        // matches `field Int` or `field Int?`
        expect(b).toMatch(new RegExp(`\\b${f}\\s+Int\\b`));
      });
    }
  }

  it("migration SQL declares money columns as INTEGER, never numeric/float", () => {
    expect(migration).toMatch(/"price" INTEGER/);
    expect(migration).toMatch(/"subtotal" INTEGER/);
    expect(migration).toMatch(/"total" INTEGER/);
    expect(migration).toMatch(/"shipping" INTEGER/);
    expect(migration).not.toMatch(/"price"\s+(NUMERIC|DECIMAL|REAL|DOUBLE)/i);
  });
});

describe("AC1 — stock is per-Variant", () => {
  it("Variant owns the stock column; Product does not", () => {
    expect(modelBlock("Variant")).toMatch(/\bstock\s+Int\b/);
    expect(modelBlock("Product")).not.toMatch(/\bstock\b/);
  });
  it("Variant has size + optional sku", () => {
    const b = modelBlock("Variant");
    expect(b).toMatch(/\bsize\s+String\b/);
    expect(b).toMatch(/\bsku\s+String\?/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC2 — Relations + FKs match BACKEND.md "Relationships".
// ─────────────────────────────────────────────────────────────────────────────
describe("AC2 — relations + FKs match BACKEND.md Relationships", () => {
  it("Product.dropId → Drop.id (optional; Core pieces have none)", () => {
    expect(modelBlock("Product")).toMatch(
      /drop\s+Drop\?\s+@relation\(fields:\s*\[dropId\],\s*references:\s*\[id\]\)/,
    );
    expect(migration).toMatch(
      /ALTER TABLE "Product" ADD CONSTRAINT "Product_dropId_fkey"[\s\S]*?REFERENCES "Drop"/,
    );
  });

  it("Product 1—N Variant (variant FK is the decremented unit)", () => {
    expect(modelBlock("Product")).toMatch(/variants\s+Variant\[\]/);
    expect(modelBlock("Variant")).toMatch(
      /product\s+Product\s+@relation\(fields:\s*\[productId\],\s*references:\s*\[id\]/,
    );
  });

  it("Order 1—N OrderLine (CartLine snapshot)", () => {
    expect(modelBlock("Order")).toMatch(/items\s+OrderLine\[\]/);
    expect(modelBlock("OrderLine")).toMatch(
      /order\s+Order\s+@relation\(fields:\s*\[orderId\]/,
    );
  });

  it("Customer 1—N Order and 1—N Address", () => {
    const c = modelBlock("Customer");
    expect(c).toMatch(/orders\s+Order\[\]/);
    expect(c).toMatch(/addresses\s+Address\[\]/);
    expect(modelBlock("Address")).toMatch(
      /customer\s+Customer\s+@relation\(fields:\s*\[customerId\]/,
    );
  });

  it("WaitlistEntry → Drop | Product (both optional)", () => {
    const w = modelBlock("WaitlistEntry");
    expect(w).toMatch(/drop\s+Drop\?\s+@relation/);
    expect(w).toMatch(/product\s+Product\?\s+@relation/);
  });

  it("indexes on FKs + Customer.email exist (per spec)", () => {
    expect(modelBlock("Product")).toMatch(/@@index\(\[dropId\]\)/);
    expect(modelBlock("Variant")).toMatch(/@@index\(\[productId\]\)/);
    expect(modelBlock("Order")).toMatch(/@@index\(\[customerId\]\)/);
    expect(modelBlock("OrderLine")).toMatch(/@@index\(\[orderId\]\)/);
    expect(modelBlock("Address")).toMatch(/@@index\(\[customerId\]\)/);
    expect(modelBlock("Customer")).toMatch(/@@index\(\[email\]\)/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC3 — Enums for Category, DropStatus, ArticleCategory, order status.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC3 — §1 union types modelled as enums", () => {
  it("Category enum = drop002 | core | access", () => {
    expect(schema).toMatch(/enum\s+Category\s*\{[\s\S]*?drop002[\s\S]*?core[\s\S]*?access[\s\S]*?\}/);
  });
  it("DropStatus enum = upcoming | live | soldout", () => {
    expect(schema).toMatch(/enum\s+DropStatus\s*\{[\s\S]*?upcoming[\s\S]*?live[\s\S]*?soldout[\s\S]*?\}/);
  });
  it("ArticleCategory enum = Process | People | Culture | Drop 002", () => {
    expect(schema).toMatch(
      /enum\s+ArticleCategory\s*\{[\s\S]*?Process[\s\S]*?People[\s\S]*?Culture[\s\S]*?Drop002[\s\S]*?\}/,
    );
    // the "Drop 002" string literal (with space) preserved via @map
    expect(schema).toMatch(/Drop002\s+@map\("Drop 002"\)/);
  });
  it("OrderStatus enum = confirmed | processing | shipped | delivered | cancelled", () => {
    expect(schema).toMatch(
      /enum\s+OrderStatus\s*\{[\s\S]*?confirmed[\s\S]*?processing[\s\S]*?shipped[\s\S]*?delivered[\s\S]*?cancelled[\s\S]*?\}/,
    );
  });
  it("migration creates all four enum types", () => {
    expect(migration).toMatch(/CREATE TYPE "Category" AS ENUM/);
    expect(migration).toMatch(/CREATE TYPE "DropStatus" AS ENUM/);
    expect(migration).toMatch(/CREATE TYPE "ArticleCategory" AS ENUM/);
    expect(migration).toMatch(/CREATE TYPE "OrderStatus" AS ENUM/);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC4 — migration applies cleanly; AC5 — prisma generate succeeds.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC4/AC5 — schema validates + initial migration exists", () => {
  it("an initial migration named *_init is present", () => {
    const dirs = fs.readdirSync(migDir).filter((d) => /_init$/.test(d));
    expect(dirs.length).toBeGreaterThan(0);
  });

  it("`prisma validate` exits 0 (schema + migration are well-formed)", { timeout: 60_000 }, () => {
    let code = 0;
    try {
      execFileSync("npx", ["prisma", "validate"], {
        cwd: root,
        stdio: "pipe",
        encoding: "utf8",
      });
    } catch (e: unknown) {
      code = (e as { status?: number }).status ?? 1;
    }
    expect(code).toBe(0);
  });

  it("generated Prisma client exposes a delegate for every model", () => {
    // If `prisma generate` failed these delegates would be undefined.
    for (const d of [
      "product",
      "variant",
      "drop",
      "article",
      "order",
      "orderLine",
      "customer",
      "address",
      "waitlistEntry",
      "newsletter",
    ]) {
      expect((prisma as unknown as Record<string, unknown>)[d]).toBeTruthy();
    }
  });

  it("lib/db.ts exports a PrismaClient singleton importable as a typed client", () => {
    const db = read("lib/db.ts");
    expect(db).toMatch(/PrismaClient/);
    expect(db).toMatch(/export/);
    expect(typeof prisma.$connect).toBe("function");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Verify plan (live DB) — tables exist with expected columns; round-trip a row
// per model; prove money/stock/enum/relation/cascade behavior.
// ─────────────────────────────────────────────────────────────────────────────
describe("verify plan — live round-trip against the test DB", () => {
  // Deterministic, namespaced ids so re-runs are idempotent.
  const P = "test0002-product";
  const D = "test0002-drop";
  const ORD = "test0002-order";
  const CUST_EMAIL = "test0002@miyaki.test";
  const NL_EMAIL = "test0002-nl@miyaki.test";

  async function cleanup() {
    await prisma.waitlistEntry.deleteMany({
      where: { OR: [{ productId: P }, { dropId: D }] },
    });
    await prisma.orderLine.deleteMany({ where: { orderId: ORD } });
    await prisma.order.deleteMany({ where: { id: ORD } });
    await prisma.address.deleteMany({
      where: { customer: { email: CUST_EMAIL } },
    });
    await prisma.order.deleteMany({
      where: { customer: { email: CUST_EMAIL } },
    });
    await prisma.customer.deleteMany({ where: { email: CUST_EMAIL } });
    await prisma.variant.deleteMany({ where: { productId: P } });
    await prisma.product.deleteMany({ where: { id: P } });
    await prisma.drop.deleteMany({ where: { id: D } });
    await prisma.article.deleteMany({ where: { id: "test0002-article" } });
    await prisma.newsletter.deleteMany({ where: { email: NL_EMAIL } });
  }

  beforeAll(async () => {
    await cleanup();
  });
  afterAll(async () => {
    await cleanup();
    await prisma.$disconnect();
  });

  it("Drop → Product (with Variants) round-trips; stock lives on Variant", async () => {
    await prisma.drop.create({
      data: {
        id: D,
        n: "999",
        title: "Test Cell",
        status: "live",
        target: new Date("2026-12-01T00:00:00Z"),
        window: "Live now",
        pieces: "Numbered to 10",
        blurb: "test blurb",
        image: "x.jpg",
        totalPieces: 10,
      },
    });
    await prisma.product.create({
      data: {
        id: P,
        name: "Test Hoodie",
        collection: "Drop 002 · Test",
        cat: "drop002",
        price: 1850,
        compareAt: 2200,
        image: "img.jpg",
        soldOut: false,
        dropId: D,
        variants: {
          create: [
            { id: `${P}-s`, size: "S", stock: 3, sku: "SKU-S" },
            { id: `${P}-m`, size: "M", stock: 0 },
          ],
        },
      },
    });

    const fetched = await prisma.product.findUniqueOrThrow({
      where: { id: P },
      include: { variants: { orderBy: { size: "asc" } }, drop: true },
    });

    // money is Int
    expect(fetched.price).toBe(1850);
    expect(Number.isInteger(fetched.price)).toBe(true);
    expect(fetched.compareAt).toBe(2200);
    // relation navigable Product → Drop
    expect(fetched.drop?.id).toBe(D);
    expect(fetched.drop?.status).toBe("live");
    // stock per-variant
    expect(fetched.variants).toHaveLength(2);
    const m = fetched.variants.find((v) => v.size === "M")!;
    expect(m.stock).toBe(0);
    const s = fetched.variants.find((v) => v.size === "S")!;
    expect(s.stock).toBe(3);
    expect(s.sku).toBe("SKU-S");
  });

  it("enum columns reject invalid values (Category / DropStatus constrained)", async () => {
    await expect(
      prisma.product.create({
        data: {
          id: "test0002-badcat",
          name: "Bad",
          collection: "x",
          // @ts-expect-error — deliberately invalid enum value
          cat: "not_a_category",
          price: 100,
          image: "x.jpg",
        },
      }),
    ).rejects.toBeTruthy();

    await expect(
      prisma.drop.create({
        data: {
          id: "test0002-baddrop",
          n: "000",
          title: "x",
          // @ts-expect-error — deliberately invalid enum value
          status: "archived",
          window: "x",
          pieces: "x",
          blurb: "x",
          image: "x.jpg",
        },
      }),
    ).rejects.toBeTruthy();
  });

  it("Customer (unique email) → Order → OrderLine + Address round-trip", async () => {
    const customer = await prisma.customer.create({
      data: {
        name: "Test Park",
        email: CUST_EMAIL,
        passwordHash: "hashed::not-plaintext",
        memberSince: "2026",
        addresses: {
          create: [
            {
              label: "Home",
              line1: "1 Test St",
              cityLine: "Jozi, 2000",
              isDefault: true,
            },
          ],
        },
      },
      include: { addresses: true },
    });
    expect(customer.addresses).toHaveLength(1);
    expect(customer.addresses[0].isDefault).toBe(true);

    const order = await prisma.order.create({
      data: {
        id: ORD,
        contactEmail: CUST_EMAIL,
        contactPhone: "0810000000",
        shipFirst: "Test",
        shipLast: "Park",
        shipAddr: "1 Test St",
        shipCity: "Johannesburg",
        shipCode: "2000",
        shipProvince: "GP",
        deliveryId: "standard",
        deliveryLabel: "Standard — The Courier Guy",
        deliveryNote: "2–4 working days",
        deliveryPrice: 0,
        subtotal: 1850,
        shipping: 0,
        total: 1850,
        // status defaults to confirmed
        customerId: customer.id,
        items: {
          create: [
            {
              name: "Test Hoodie",
              size: "S",
              qty: 1,
              price: 1850,
              image: "img.jpg",
              productId: P,
            },
          ],
        },
      },
      include: { items: true, customer: true },
    });

    // money Int + default enum
    expect(Number.isInteger(order.subtotal)).toBe(true);
    expect(order.status).toBe("confirmed");
    expect(order.shipping).toBe(0);
    // relation navigable Order → OrderLine, Order → Customer
    expect(order.items).toHaveLength(1);
    expect(order.items[0].price).toBe(1850);
    expect(order.customer?.email).toBe(CUST_EMAIL);

    // Customer.email is unique
    await expect(
      prisma.customer.create({
        data: {
          name: "Dup",
          email: CUST_EMAIL,
          passwordHash: "h",
          memberSince: "2026",
        },
      }),
    ).rejects.toBeTruthy();
  });

  it("WaitlistEntry attaches to a Drop or a Product; Newsletter email is unique", async () => {
    const wDrop = await prisma.waitlistEntry.create({
      data: { email: "w@miyaki.test", dropId: D },
    });
    const wProd = await prisma.waitlistEntry.create({
      data: { email: "w2@miyaki.test", productId: P },
    });
    expect(wDrop.dropId).toBe(D);
    expect(wProd.productId).toBe(P);

    await prisma.newsletter.create({ data: { email: NL_EMAIL } });
    await expect(
      prisma.newsletter.create({ data: { email: NL_EMAIL } }),
    ).rejects.toBeTruthy();
  });

  it("Article round-trips with DateTime date + Boolean feature", async () => {
    const a = await prisma.article.create({
      data: {
        id: "test0002-article",
        kicker: "Field notes",
        category: "Process",
        title: "T",
        excerpt: "e",
        date: new Date("2026-06-02T00:00:00Z"),
        read: "6 min",
        author: "A",
        image: "x.jpg",
        feature: true,
      },
    });
    expect(a.date instanceof Date).toBe(true);
    expect(a.feature).toBe(true);
  });

  it("Variant deletes cascade when the parent Product is removed", async () => {
    // Re-fetch count, delete product, assert orphan variants are gone.
    const before = await prisma.variant.count({ where: { productId: P } });
    expect(before).toBeGreaterThan(0);

    // Remove dependents that block the product delete (FK on waitlist is SET NULL,
    // orderLine.productId is a bare string — no FK — so only variants cascade).
    await prisma.waitlistEntry.deleteMany({ where: { productId: P } });
    await prisma.product.delete({ where: { id: P } });

    const after = await prisma.variant.count({ where: { productId: P } });
    expect(after).toBe(0);
  });

  it("OrderLine deletes cascade when the parent Order is removed", async () => {
    const before = await prisma.orderLine.count({ where: { orderId: ORD } });
    expect(before).toBeGreaterThan(0);
    await prisma.order.delete({ where: { id: ORD } });
    const after = await prisma.orderLine.count({ where: { orderId: ORD } });
    expect(after).toBe(0);
  });

  it("Prisma.dmmf confirms money/stock fields are scalar Int at the type level", () => {
    const byModel = (name: string) =>
      Prisma.dmmf.datamodel.models.find((m) => m.name === name)!;
    const field = (model: string, f: string) =>
      byModel(model).fields.find((x) => x.name === f)!;

    expect(field("Product", "price").type).toBe("Int");
    expect(field("Order", "total").type).toBe("Int");
    expect(field("Variant", "stock").type).toBe("Int");
    expect(field("OrderLine", "price").type).toBe("Int");
    // stock is NOT a field on Product
    expect(byModel("Product").fields.some((f) => f.name === "stock")).toBe(false);
  });
});
