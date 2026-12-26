/**
 * Spec 0023 — Wire data layer (integration). ACCEPTANCE SUITE.
 *
 * Proves the final integration step: the SM_API seam is LIVE (every method reads
 * its real endpoint/DB, no mock-array path at runtime), and the full shopper
 * journey works end-to-end against the seeded TEST DB with server-authoritative
 * totals + stock decrement.
 *
 * Acceptance criteria (specs/0023-wire-data-layer.md):
 *  AC1: Every SM_API method calls its real endpoint; no component imports mock
 *       arrays at runtime. (Asserted: SM_API returns the DB, not the static
 *       SM_PRODUCTS/SM_CATALOGUE mocks — a DB-only fact, e.g. per-variant data.)
 *  AC2: Home/PLP/PDP/cart/checkout→confirmation/drops/journal/account/wishlist/
 *       lookbook-search/legal render from the DB. (Screen-render coverage lives in
 *       the per-screen suites — home/drops/journal/cart/checkout/pdp/etc — which
 *       all bind to this same live seam under vitest.setup's registered readers;
 *       here we assert the seam itself returns DB data + the e2e journey renders.)
 *  AC3: Loading + error states present on data-driven screens.
 *  AC4: End-to-end shopper journey passes: browse → PDP → add to cart → checkout
 *       → confirmation, with server-authoritative totals + stock decrement.
 *
 * Test / verify plan:
 *  - Scripted integration of the full journey against a seeded DB.
 *  - Regression: 0004–0010 API + 0012–0022 component suites still pass (run via
 *    the full `npm test`).
 *
 * Strategy: drive the REAL route handlers in-process against the test DB (like
 * cart-api.test.ts / checkout-api.test.ts), threading the cart cookie. Every
 * mutation is cleaned up (orders deleted, decremented stock restored) so other
 * suites' seed-count assumptions are untouched.
 *
 * Cross-checks (read-only): BACKEND.md §2 (endpoint↔SM_API), §3 (server rules);
 * designs/components/data.jsx (the seam); prisma/seed.ts (seed facts).
 */
import { describe, it, expect, beforeAll, afterAll, afterEach, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";

// Checkout resolves an optional logged-in customer via next/headers cookies();
// there's no request scope under Vitest, so install a guest (no session) store.
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { SM_API, SM_CONFIG, SM_PRODUCTS, SM_CATALOGUE } from "@/lib/sm-api";

import { GET as getProducts } from "@/app/api/products/route";
import { GET as getProduct } from "@/app/api/products/[id]/route";
import { GET as getDrops } from "@/app/api/drops/route";
import { GET as getArticles } from "@/app/api/journal/route";
import { GET as getCart, POST as postCart } from "@/app/api/cart/route";
import { POST as postCheckout } from "@/app/api/checkout/route";
import { GET as getOrder } from "@/app/api/order/[id]/route";

const DB_URL = process.env.DATABASE_URL || "";

beforeAll(async () => {
  if (!/sir_miyaki_test/.test(DB_URL)) {
    throw new Error(`Refusing to run: DATABASE_URL must target sir_miyaki_test. Got: ${DB_URL}`);
  }
  await prisma.$connect();
});
afterAll(async () => {
  await prisma.$disconnect();
});

// ── Cleanup tracking for the e2e journey (orders + stock) ──────────────────────
const createdOrderIds = new Set<string>();
const stockToRestore: Array<{ variantId: string; qty: number }> = [];
afterEach(async () => {
  for (const { variantId, qty } of stockToRestore.splice(0)) {
    await prisma.variant.update({ where: { id: variantId }, data: { stock: { increment: qty } } });
  }
  for (const id of Array.from(createdOrderIds)) {
    await prisma.order.deleteMany({ where: { id } });
    createdOrderIds.delete(id);
  }
});

/* ── Route-handler helpers (cookie-threaded cart) ──────────────────────────── */
function cookieFrom(res: { headers: Headers }): string | undefined {
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) return undefined;
  const first = setCookie.split(/,(?=[^ ;]+=)/)[0];
  const pair = first.split(";")[0].trim();
  return pair.startsWith("sm_cart=") ? pair : undefined;
}
function withCookie(url: string, cookie?: string, init?: Omit<RequestInit, "signal">): NextRequest {
  const headers = new Headers(init?.headers);
  if (cookie) headers.set("cookie", cookie);
  return new NextRequest(url, { ...init, headers });
}
async function cartGet(cookie?: string, query = "") {
  const res = await getCart(withCookie(`http://test.local/api/cart${query}`, cookie));
  return { status: res.status, body: await res.json(), cookie: cookieFrom(res) ?? cookie };
}
async function cartAdd(payload: unknown, cookie?: string) {
  const res = await postCart(
    withCookie("http://test.local/api/cart", cookie, { method: "POST", body: JSON.stringify(payload) }),
  );
  return { status: res.status, body: await res.json(), cookie: cookieFrom(res) ?? cookie };
}
async function checkout(payload: unknown) {
  const res = await postCheckout(
    new NextRequest("http://test.local/api/checkout", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    }),
  );
  const body = await res.json();
  if (res.status === 201 && body?.id) {
    createdOrderIds.add(body.id);
    const access = res.cookies.get("kg_order_access")?.value;
    if (access) orderAccess.set(body.id, access);
    for (const line of body.items ?? []) {
      const v = await prisma.variant.findFirst({
        where: { productId: line.productId, size: line.size },
        select: { id: true },
      });
      if (v) stockToRestore.push({ variantId: v.id, qty: line.qty });
    }
  }
  return { status: res.status, body };
}
// Checkout hands the placing browser a kg_order_access cookie; the order read
// requires it (or the owner's session).
const orderAccess = new Map<string, string>();
async function orderGet(id: string) {
  const token = orderAccess.get(id);
  const res = await getOrder(
    new NextRequest(`http://test.local/api/order/${id}`, {
      headers: token ? { cookie: `kg_order_access=${token}` } : {},
    }),
    { params: Promise.resolve({ id }) },
  );
  return { status: res.status, body: await res.json() };
}
async function stockOf(productId: string, size: string): Promise<number> {
  const v = await prisma.variant.findFirstOrThrow({ where: { productId, size }, select: { stock: true } });
  return v.stock;
}

/* ════════════════════════════════════════════════════════════════════════
 * AC1 — Every SM_API method calls its real endpoint/DB (no mock-array path).
 * The seam (vitest.setup registers the server readers) must return the SEEDED
 * DB, not the static SM_PRODUCTS (6) / SM_CATALOGUE (9) mocks. We assert
 * DB-only facts so a regression to the mock path would fail loudly.
 * ════════════════════════════════════════════════════════════════════════ */
describe("AC1 — SM_API is LIVE: reads the DB, not the in-memory mock arrays", () => {
  it("the seam endpoints are mapped to the real /api paths (BACKEND.md §2)", () => {
    expect(SM_CONFIG.api.products).toBe("/api/products");
    expect(SM_CONFIG.api.product).toBe("/api/products/:id");
    expect(SM_CONFIG.api.articles).toBe("/api/journal");
    expect(SM_CONFIG.api.article).toBe("/api/journal/:id");
    expect(SM_CONFIG.api.drops).toBe("/api/drops");
    expect(SM_CONFIG.api.cart).toBe("/api/cart");
    expect(SM_CONFIG.api.checkout).toBe("/api/checkout");
    expect(SM_CONFIG.api.order).toBe("/api/order/:id");
  });

  it("getProducts() returns the 11 seeded products — NOT the 6-item SM_PRODUCTS mock", async () => {
    const list = await SM_API.getProducts();
    expect(list).toHaveLength(11); // SM_PRODUCTS mock is only 6
    expect(list.length).not.toBe(SM_PRODUCTS.length);
    // The DB rows match the catalogue by id (and carry a derived soldOut flag the
    // static SM_PRODUCTS array does not compute the same way).
    expect(list.map((p) => p.id).sort()).toEqual(SM_CATALOGUE.map((p) => p.id).sort());
  });

  it("getProducts({category}) narrows server-side from the DB (drop002 bucket)", async () => {
    const drop = await SM_API.getProducts({ category: "drop002" });
    expect(drop.length).toBeGreaterThan(0);
    expect(drop.every((p) => p.id)).toBe(true);
    // p1/p4/p9 are the Drop 002 pieces; none of the Core/Access pieces appear.
    const ids = drop.map((p) => p.id).sort();
    expect(ids).toEqual(["p1", "p4", "p9"]);
  });

  it("getProduct(p1) carries per-VARIANT data (DB-only fact, not in SM_PRODUCTS)", async () => {
    const p = (await SM_API.getProduct("p1")) as unknown as {
      id: string; price: number; variants?: Array<{ size: string; stock: number; sku?: string }>;
    };
    expect(p).toBeTruthy();
    expect(p.id).toBe("p1");
    expect(p.price).toBe(1850);
    // Variants come from the DB join — the static SM_PRODUCTS mock has no variants.
    expect(Array.isArray(p.variants)).toBe(true);
    const m = p.variants!.find((v) => v.size === "M");
    const l = p.variants!.find((v) => v.size === "L");
    expect(m?.stock).toBe(8); // seeded M stock
    expect(l?.stock).toBe(0); // seeded L sold out
  });

  it("getProduct() reflects the LIVE DB: mutating a variant changes the read", async () => {
    const v = await prisma.variant.findFirstOrThrow({ where: { productId: "p6", size: "XS" } });
    const before = (await SM_API.getProduct("p6")) as unknown as { variants: Array<{ size: string; stock: number }> };
    const beforeXs = before.variants.find((x) => x.size === "XS")!.stock;
    try {
      await prisma.variant.update({ where: { id: v.id }, data: { stock: beforeXs + 7 } });
      const after = (await SM_API.getProduct("p6")) as unknown as { variants: Array<{ size: string; stock: number }> };
      expect(after.variants.find((x) => x.size === "XS")!.stock).toBe(beforeXs + 7);
    } finally {
      await prisma.variant.update({ where: { id: v.id }, data: { stock: beforeXs } });
    }
  });

  it("getProduct(unknown) → null (not a mock array fallback)", async () => {
    expect(await SM_API.getProduct("does-not-exist")).toBeNull();
  });

  it("getArticles() returns the seeded journal rows", async () => {
    const arts = await SM_API.getArticles();
    expect(arts.length).toBeGreaterThan(0);
    expect(arts.every((a) => a.id && a.title)).toBe(true);
    // j1 is the featured Shadow Cell process note (seeded).
    expect(arts.map((a) => a.id)).toContain("j1");
  });

  it("getDrops() returns the seeded release calendar (d001/d002/d003)", async () => {
    const drops = await SM_API.getDrops();
    expect(drops.map((d) => d.id).sort()).toEqual(["d001", "d002", "d003"]);
    // Phases are enforced from the DB: d002 live, d001 soldout, d003 upcoming.
    const byId = Object.fromEntries(drops.map((d) => [d.id, d]));
    expect(byId.d002.status).toBe("live");
    expect(byId.d001.status).toBe("soldout");
    expect(byId.d003.status).toBe("upcoming");
  });

  it("the live API route handlers agree with the seam (same DB shapes)", async () => {
    const viaSeam = await SM_API.getProducts();
    const viaRoute = await getProducts(new NextRequest("http://test.local/api/products")).then((r) => r.json());
    expect(viaRoute).toHaveLength(viaSeam.length);
    expect((viaRoute as Array<{ id: string }>).map((p) => p.id).sort()).toEqual(
      viaSeam.map((p) => p.id).sort(),
    );
    const oneRoute = await getProduct(new NextRequest("http://test.local/api/products/p1"), {
      params: Promise.resolve({ id: "p1" }),
    }).then((r) => r.json());
    expect((oneRoute as { id: string }).id).toBe("p1");
    const dropsRoute = await getDrops().then((r) => r.json());
    expect((dropsRoute as Array<{ id: string }>).map((d) => d.id).sort()).toEqual(["d001", "d002", "d003"]);
    const artsRoute = await getArticles(new NextRequest("http://test.local/api/journal")).then((r) => r.json());
    expect((artsRoute as Array<{ id: string }>).map((a) => a.id)).toContain("j1");
  });
});

/* ════════════════════════════════════════════════════════════════════════
 * AC3 — Loading + error states present on data-driven screens.
 * ════════════════════════════════════════════════════════════════════════ */
describe("AC3 — global loading + error states exist on the data-driven app", () => {
  it("the route loading line is a default component, used by the pages that stream", async () => {
    const mod = await import("@/app/_components/RouteLoading");
    expect(typeof mod.default).toBe("function");
    for (const page of ["signin", "signup"]) {
      const src = fs.readFileSync(path.join(process.cwd(), `app/${page}/loading.tsx`), "utf8");
      expect(src).toContain('export { default } from "@/app/_components/RouteLoading"');
    }
  });

  it("has no loading screen around the whole site, so an unknown store gets a real 404", () => {
    // A loading.tsx in app/ would wrap the store pages too: they would start
    // streaming before knowing the store doesn't exist, and answer 200.
    expect(fs.existsSync(path.join(process.cwd(), "app/loading.tsx"))).toBe(false);
  });

  it("keeps the store home's loading outline to the home, and checks each missing page first", () => {
    // app/[store]/loading.tsx would wrap every store page, so a missing
    // product or order would answer 200; the home's outline lives in a group.
    expect(fs.existsSync(path.join(process.cwd(), "app/[store]/loading.tsx"))).toBe(false);
    expect(fs.existsSync(path.join(process.cwd(), "app/[store]/(home)/loading.tsx"))).toBe(true);
    for (const dir of ["p/[product]", "order/[ref]", "pay/[ref]", "shipping"]) {
      const src = fs.readFileSync(path.join(process.cwd(), `app/[store]/${dir}/layout.tsx`), "utf8");
      expect(src, dir).toContain("notFound()");
    }
  });

  it("app/error.tsx exists and is a client error boundary (default export)", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "app/error.tsx"), "utf8");
    expect(src).toMatch(/^"use client"/m);
    expect(src).toMatch(/export default function/);
    // It offers a recovery affordance (reset()).
    expect(src).toMatch(/reset\s*\(\)/);
  });

  it("the PDP client surface carries explicit loading + error branches", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "app/product/[id]/Pdp.tsx"), "utf8");
    expect(src).toMatch(/if \(loading\)/);
    expect(src).toMatch(/if \(error\)/);
    expect(src).toMatch(/Loading…/);
  });
});

/* ════════════════════════════════════════════════════════════════════════
 * AC2 (shell) — layout mounts the integration chrome + header search → /search.
 * (Per-screen DB rendering is covered by the home/drops/journal/cart/checkout/
 * pdp/etc suites that bind to this same live seam.)
 * ════════════════════════════════════════════════════════════════════════ */
describe("AC2 — app shell wires the global cart + cookie consent + connected header", () => {
  const layout = fs.readFileSync(path.join(process.cwd(), "app/layout.tsx"), "utf8");

  // The Kgosi root layout is a plain shell now; the old store pages redirect to
  // the streetwear demo store. The single-store chrome stays as modules for the
  // archived screens, but the root layout no longer mounts it.
  it("the root layout mounts the original cookie banner on every page", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "app/_components/CookieBanner.tsx"), "utf8");
    expect(src).toMatch(/export (default )?function CookieBanner\b/);
    expect(layout).toMatch(/<CookieBanner\b/);
  });

  it("the single-shop cart and connected header stay out of the root layout (each store mounts its own)", () => {
    const modules: Array<[string, string]> = [
      ["CartProvider", "app/cart/CartProvider.tsx"],
      ["CartDrawer", "app/cart/CartDrawer.tsx"],
      ["HeaderConnected", "components/shell/HeaderConnected.tsx"],
    ];
    for (const [name, file] of modules) {
      const src = fs.readFileSync(path.join(process.cwd(), file), "utf8");
      expect(src, `${file} exports ${name}`).toMatch(new RegExp(`export (default )?function ${name}\\b`));
      expect(layout, `layout still mounts ${name}`).not.toMatch(new RegExp(`<${name}\\b`));
    }
  });

  it("the side-effect import registers the server DB readers (renders from Postgres)", () => {
    expect(layout).toMatch(/@\/lib\/server-data/);
  });

  it("header search icon points at the /search overlay route (was /shop)", () => {
    const header = fs.readFileSync(path.join(process.cwd(), "components/shell/Header.tsx"), "utf8");
    // The shop's own icon links are the Header's defaults; stores pass their own.
    expect(header).toMatch(/const SHOP_ICONS[^}]*search: "\/search"/);
    expect(header).toMatch(/href=\{icons\.search\} aria-label="Search"/);
    expect(header).not.toMatch(/search: "\/shop"/);
  });
});

/* ════════════════════════════════════════════════════════════════════════
 * AC4 — Full shopper journey end-to-end (server-authoritative totals + stock
 * decrement). Drives the real handlers in-process against the seeded DB.
 *   browse → PDP → add to cart → add same size (de-dupe) → checkout → order read.
 * ════════════════════════════════════════════════════════════════════════ */
describe("AC4 — end-to-end shopper journey (browse → PDP → cart → checkout → confirmation)", () => {
  it("walks the full journey with server-authoritative totals + stock decrement", async () => {
    // 1) BROWSE — the catalogue comes from the DB via the seam.
    const catalogue = await SM_API.getProducts();
    expect(catalogue.find((p) => p.id === "p1")).toBeTruthy();

    // 2) PDP — read the product the shopper opens (DB, with variants).
    const product = (await SM_API.getProduct("p1")) as unknown as { id: string; price: number };
    expect(product.id).toBe("p1");
    expect(product.price).toBe(1850);

    // 3) ADD TO CART — add p1/M ×2; server recomputes line price + totals.
    const add1 = await cartAdd({ productId: "p1", size: "M", qty: 1 });
    expect(add1.status).toBe(200);
    expect(add1.body.lines).toHaveLength(1);
    expect(add1.body.lines[0].id).toBe("p1-M");
    expect(add1.body.lines[0].price).toBe(1850); // server price, not client

    // 4) DE-DUPE — adding the same product+size increments the SAME line.
    const add2 = await cartAdd({ productId: "p1", size: "M", qty: 1 }, add1.cookie);
    expect(add2.status).toBe(200);
    expect(add2.body.lines).toHaveLength(1); // de-duped, not a 2nd line
    expect(add2.body.lines[0].qty).toBe(2);
    expect(add2.body.subtotal).toBe(3700); // 1850 × 2 — recomputed server-side
    expect(add2.body.shipping).toBe(0); // ≥ R1500 → free standard
    expect(add2.body.total).toBe(3700);

    // GET reflects the persisted cart (cookie-backed).
    const view = await cartGet(add2.cookie);
    expect(view.body.lines[0].qty).toBe(2);

    // 5) CHECKOUT — server recomputes money/stock/phase, decrements stock atomically.
    const mBefore = await stockOf("p1", "M");
    const res = await checkout({
      contact: { email: "shopper@example.com", phone: "+27 82 000 0000" },
      ship: { first: "Mia", last: "Park", addr: "12 Fox St", city: "Johannesburg", code: "2094", province: "Gauteng" },
      delivery: "standard",
      items: [{ id: "p1", size: "M", qty: 2 }],
    });
    expect(res.status).toBe(201);
    expect(res.body.id).toMatch(/^SM-/);
    expect(res.body.status).toBe("confirmed");
    // Server-authoritative totals on the confirmed order.
    expect(res.body.subtotal).toBe(3700);
    expect(res.body.shipping).toBe(0);
    expect(res.body.total).toBe(3700);
    expect(res.body.items[0]).toMatchObject({ productId: "p1", size: "M", qty: 2, price: 1850 });

    // 6) STOCK DECREMENT — the purchased variant dropped by exactly the qty.
    const mAfter = await stockOf("p1", "M");
    expect(mBefore - mAfter).toBe(2);

    // 7) CONFIRMATION — GET /api/order/:id returns the §2 order shape.
    const conf = await orderGet(res.body.id);
    expect(conf.status).toBe(200);
    expect(conf.body.id).toBe(res.body.id);
    expect(conf.body.total).toBe(3700);
    expect(conf.body.items[0]).toMatchObject({ productId: "p1", size: "M", qty: 2 });
  });

  it("client-sent prices/totals are ignored — checkout uses the DB catalogue", async () => {
    const res = await checkout({
      contact: { email: "x@y.com", phone: "+27 11 000 0000" },
      ship: { first: "A", last: "B", addr: "1 St", city: "JHB", code: "2000", province: "Gauteng" },
      delivery: "standard",
      subtotal: 1, total: 1, shipping: 0,
      items: [{ id: "p6", size: "XS", qty: 1, price: 1, name: "FAKE" }],
    });
    expect(res.status).toBe(201);
    expect(res.body.subtotal).toBe(390); // DB price, not client 1
    expect(res.body.shipping).toBe(95); // < R1500
    expect(res.body.total).toBe(485);
    expect(res.body.items[0].price).toBe(390);
    expect(res.body.items[0].name).not.toBe("FAKE");
  });

  it("a sold-out size is rejected mid-journey with no order + no stock change (rollback)", async () => {
    const ordersBefore = await prisma.order.count();
    const res = await checkout({
      contact: { email: "x@y.com", phone: "+27 11 000 0000" },
      ship: { first: "A", last: "B", addr: "1 St", city: "JHB", code: "2000", province: "Gauteng" },
      delivery: "standard",
      items: [{ id: "p1", size: "L", qty: 1 }], // L stock 0
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe("SOLD_OUT");
    expect(await prisma.order.count()).toBe(ordersBefore);
    expect(await stockOf("p1", "L")).toBe(0);
  });
});
