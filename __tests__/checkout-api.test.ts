/**
 * Spec 0008 — Checkout API (Backend).
 *
 * Adversarial acceptance suite for:
 *   POST /api/checkout  { contact, ship, delivery, items } → Order (201)
 *   GET  /api/order/:id → Order (§2 shape) | 404 NOT_FOUND
 *
 * Drives the route handlers directly. Checkout DECREMENTS per-variant stock and
 * CREATES orders in the shared test DB, so every test that mutates state cleans
 * up after itself: orders created here are tracked and deleted in afterEach, and
 * decremented stock is restored. We assert stock via Prisma DELTAS (before/after)
 * rather than absolute counts so we never collide with other suites' seed-count
 * assumptions.
 *
 * Seed facts (TEST DB sir_miyaki_test), confirmed live:
 *   p1 price 1850, drop "live": XS5 S2 M8 L0 XL3  (size L sold out)
 *   p3 price 690 : XS5 S2 M8 L0 XL3
 *   p4 soldOut (every variant stock 0), drop "live"
 *   p6 price 390 : XS5 S2 M8 L0 XL3
 *   Shipping: free >= R1500 standard else R95; express R180; collect R0. Integer ZAR.
 *
 * Cross-checks (read-only): BACKEND.md §2 (recompute, /order/:id), §3.2 shipping,
 *   §3.3 drop phase, §3.4 inventory, §3.7 POPIA (no card storage);
 *   designs/components/data.jsx (SM_CONFIG.api.checkout / SM_API.createCheckout);
 *   designs/components/checkout.jsx (DELIVERY_OPTS). Tests file only — never edits impl.
 */
import { describe, it, expect, afterEach, vi } from "vitest";

// ── Mock next/headers cookies() with a controllable session store ─────────────
// The checkout route resolves an optional logged-in customer via
// getSessionCustomerId() → cookies() (next/headers). There's no request scope
// under Vitest, so we install a tiny in-memory store. Default = guest (no token),
// which is the common case; a single test primes a token to exercise the
// logged-in association path.
let currentSessionToken: string | undefined;
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "sm_session" && currentSessionToken !== undefined
        ? { name, value: currentSessionToken }
        : undefined,
  }),
}));

import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { createSessionToken } from "@/lib/auth";
import { POST as postCheckout } from "@/app/api/checkout/route";
import { GET as getOrder } from "@/app/api/order/[id]/route";

const CHECKOUT_URL = "http://test.local/api/checkout";

// ── Cleanup tracking ──────────────────────────────────────────────────────────
// Track every order id we create so afterEach can delete it (OrderLines cascade),
// and every variant decrement we caused so we can restore exact stock.
const createdOrderIds = new Set<string>();
const stockToRestore: Array<{ variantId: string; qty: number }> = [];

afterEach(async () => {
  currentSessionToken = undefined; // back to guest for the next test
  for (const { variantId, qty } of stockToRestore.splice(0)) {
    await prisma.variant.update({
      where: { id: variantId },
      data: { stock: { increment: qty } },
    });
  }
  for (const id of Array.from(createdOrderIds)) {
    await prisma.order.deleteMany({ where: { id } });
    createdOrderIds.delete(id);
  }
});

// ── Request helpers ─────────────────────────────────────────────────────────
async function callCheckout(payload: unknown) {
  const res = await postCheckout(
    new NextRequest(CHECKOUT_URL, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: typeof payload === "string" ? payload : JSON.stringify(payload),
    }),
  );
  const body = await res.json();
  // If an order was created, register it AND its decrements for cleanup.
  if (res.status === 201 && body?.id) {
    createdOrderIds.add(body.id);
    // Remember the order-access cookie the shopper's browser would now hold.
    const access = res.cookies.get("kg_order_access")?.value;
    if (access) orderAccessCookies.set(body.id, access);
    for (const line of body.items ?? []) {
      // The order snapshots productId + size + qty; map back to the variant.
      const variant = await prisma.variant.findFirst({
        where: { productId: line.productId, size: line.size },
        select: { id: true },
      });
      if (variant) stockToRestore.push({ variantId: variant.id, qty: line.qty });
    }
  }
  return { status: res.status, body };
}

// The order read is only open to the browser that placed the order (it holds
// the kg_order_access cookie set by checkout) or the signed-in owner. By
// default we send the cookie checkout handed out; pass `access: null` to read
// as a stranger.
const orderAccessCookies = new Map<string, string>();
async function callGetOrder(id: string, access?: string | null) {
  const token = access === undefined ? orderAccessCookies.get(id) : access;
  const res = await getOrder(
    new NextRequest(`http://test.local/api/order/${id}`, {
      headers: token ? { cookie: `kg_order_access=${token}` } : {},
    }),
    { params: Promise.resolve({ id }) },
  );
  return { status: res.status, body: await res.json() };
}

// ── Fixtures ──────────────────────────────────────────────────────────────
const CONTACT = { email: "shopper@example.com", phone: "+27 82 000 0000" };
const SHIP = {
  first: "Mia",
  last: "Park",
  addr: "12 Fox Street, Maboneng",
  city: "Johannesburg",
  code: "2094",
  province: "Gauteng",
};

function payload(overrides: Record<string, unknown> = {}) {
  return {
    contact: CONTACT,
    ship: SHIP,
    delivery: "standard",
    items: [{ id: "p6", size: "XS", qty: 1 }],
    ...overrides,
  };
}

/** Current stock for a product+size in the test DB. */
async function stockOf(productId: string, size: string): Promise<number> {
  const v = await prisma.variant.findFirstOrThrow({
    where: { productId, size },
    select: { stock: true },
  });
  return v.stock;
}

// ═══════════════════════════════════════════════════════════════════════════
// AC1 — Valid checkout → confirmed Order, recomputed totals, stock decremented.
// ═══════════════════════════════════════════════════════════════════════════
describe("POST /api/checkout — successful checkout (AC1)", () => {
  it("creates a confirmed Order with an SM- id and §2 shape", async () => {
    const { status, body } = await callCheckout(payload({ items: [{ id: "p6", size: "XS", qty: 1 }] }));

    expect(status).toBe(201);
    expect(body.id).toMatch(/^SM-/);
    expect(body.status).toBe("confirmed");
    // §1/§2 Order shape
    expect(body.contact).toEqual(CONTACT);
    expect(body.ship).toEqual(SHIP);
    expect(body.delivery).toMatchObject({ id: "standard", price: 95 });
    expect(typeof body.createdAt).toBe("string");
    expect(Array.isArray(body.items)).toBe(true);
    // Line snapshot carries the catalogue price + identity.
    const line = body.items[0];
    expect(line).toMatchObject({ productId: "p6", size: "XS", qty: 1, price: 390 });
    expect(typeof line.image).toBe("string");
  });

  it("recomputes subtotal/shipping/total from DB prices (integer ZAR)", async () => {
    // p6 @ 390 x 1 = 390 subtotal; < R1500 standard → shipping 95; total 485.
    const { body } = await callCheckout(payload({ items: [{ id: "p6", size: "XS", qty: 1 }] }));
    expect(body.subtotal).toBe(390);
    expect(body.shipping).toBe(95);
    expect(body.total).toBe(485);
    expect(Number.isInteger(body.subtotal)).toBe(true);
    expect(Number.isInteger(body.total)).toBe(true);
  });

  it("decrements the purchased variant's stock by exactly the qty (delta)", async () => {
    const before = await stockOf("p6", "M");
    const { status, body } = await callCheckout(payload({ items: [{ id: "p6", size: "M", qty: 2 }] }));
    expect(status).toBe(201);
    const after = await stockOf("p6", "M");
    expect(before - after).toBe(2);
    // Confirms the line snapshot we cleaned up matches what we decremented.
    expect(body.items[0]).toMatchObject({ productId: "p6", size: "M", qty: 2 });
  });

  it("persists an OrderLine snapshot readable via GET /api/order/:id", async () => {
    const { body: created } = await callCheckout(payload({ items: [{ id: "p1", size: "XS", qty: 1 }] }));
    const { status, body } = await callGetOrder(created.id);
    expect(status).toBe(200);
    expect(body.id).toBe(created.id);
    expect(body.items[0]).toMatchObject({ productId: "p1", size: "XS", qty: 1, price: 1850 });
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// AC2 — Client-sent totals/prices are ignored (recomputed server-side).
// ═══════════════════════════════════════════════════════════════════════════
describe("POST /api/checkout — client amounts ignored (AC2)", () => {
  it("ignores bogus client price/subtotal/shipping/total and uses the catalogue", async () => {
    const { status, body } = await callCheckout(
      payload({
        // Attacker tries to pay R1 with free shipping for a R390 item.
        subtotal: 1,
        shipping: 0,
        total: 1,
        items: [{ id: "p6", size: "XS", qty: 1, price: 1, name: "FAKE", image: "x" }],
      }),
    );
    expect(status).toBe(201);
    expect(body.subtotal).toBe(390); // not 1
    expect(body.shipping).toBe(95); // not 0
    expect(body.total).toBe(485); // not 1
    expect(body.items[0].price).toBe(390); // not 1
    expect(body.items[0].name).not.toBe("FAKE"); // name snapshotted from DB
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// AC3 — A sold-out / out-of-stock line is rejected; no partial order, no stock
//       change (transactional rollback). Maps to verify-plan "stale-stock".
// ═══════════════════════════════════════════════════════════════════════════
describe("POST /api/checkout — sold-out size rejection + rollback (AC3)", () => {
  it("rejects a line whose size is sold out (p1 L stock 0) → 409 SOLD_OUT, no order", async () => {
    const countBefore = await prisma.order.count();
    const { status, body } = await callCheckout(payload({ items: [{ id: "p1", size: "L", qty: 1 }] }));
    expect(status).toBe(409);
    expect(body.error.code).toBe("SOLD_OUT");
    expect(typeof body.error.message).toBe("string");
    // No order written.
    expect(await prisma.order.count()).toBe(countBefore);
    // Sanity: the sold-out variant is still 0 (unchanged).
    expect(await stockOf("p1", "L")).toBe(0);
  });

  it("rejects when requested qty exceeds available stock (over-stock)", async () => {
    // p1 size S stock 2 → request 3.
    const before = await stockOf("p1", "S");
    const { status, body } = await callCheckout(payload({ items: [{ id: "p1", size: "S", qty: before + 1 }] }));
    expect(status).toBe(409);
    expect(["SOLD_OUT", "INSUFFICIENT_STOCK"]).toContain(body.error.code);
    expect(await stockOf("p1", "S")).toBe(before); // untouched
  });

  it("rolls back the WHOLE order when ANY line is unavailable (no partial decrement)", async () => {
    // Line 1 (p6 XS, in stock) + Line 2 (p1 L, sold out). The whole tx must abort:
    // p6 XS stock must be UNCHANGED and NO order created.
    const p6Before = await stockOf("p6", "XS");
    const ordersBefore = await prisma.order.count();
    const { status, body } = await callCheckout(
      payload({
        items: [
          { id: "p6", size: "XS", qty: 1 },
          { id: "p1", size: "L", qty: 1 },
        ],
      }),
    );
    expect(status).toBe(409);
    expect(body.error.code).toBe("SOLD_OUT");
    expect(await stockOf("p6", "XS")).toBe(p6Before); // NOT decremented
    expect(await prisma.order.count()).toBe(ordersBefore); // NO partial order
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// AC4 — Non-purchasable (soldout / upcoming) product rejected.
// ═══════════════════════════════════════════════════════════════════════════
describe("POST /api/checkout — non-purchasable product (AC4)", () => {
  it("rejects a sold-out product (p4) → 409 NOT_PURCHASABLE, no order", async () => {
    const ordersBefore = await prisma.order.count();
    const { status, body } = await callCheckout(payload({ items: [{ id: "p4", size: "M", qty: 1 }] }));
    expect(status).toBe(409);
    expect(body.error.code).toBe("NOT_PURCHASABLE");
    expect(await prisma.order.count()).toBe(ordersBefore);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// AC5 — No card fields stored on the Order (POPIA §3.7 / PayFast boundary).
// ═══════════════════════════════════════════════════════════════════════════
describe("POST /api/checkout — no card data persisted (AC5)", () => {
  it("never stores card fields even when the client sends them", async () => {
    const { status, body } = await callCheckout(
      payload({
        items: [{ id: "p6", size: "XS", qty: 1 }],
        // Hostile client tries to smuggle card data through the payload.
        pay: { name: "Mia Park", card: "4111 1111 1111 1111", exp: "12/29", cvv: "123" },
        card: "4111111111111111",
        cvv: "123",
      }),
    );
    expect(status).toBe(201);

    // Response must not echo any card fields.
    const responseJson = JSON.stringify(body);
    expect(responseJson).not.toMatch(/4111/);
    expect(body).not.toHaveProperty("card");
    expect(body).not.toHaveProperty("cvv");
    expect(body).not.toHaveProperty("pay");

    // The persisted Order row must have no card columns / values.
    const rawOrder = await prisma.order.findUniqueOrThrow({ where: { id: body.id } });
    const rawJson = JSON.stringify(rawOrder).toLowerCase();
    expect(rawJson).not.toMatch(/4111/);
    expect(Object.keys(rawOrder).some((k) => /card|cvv|cvc|pan/.test(k.toLowerCase()))).toBe(false);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// Customer association — guest checkout allowed; a logged-in session links the
// order to its customer (dev note; not trusting the client to send a customer id).
// ═══════════════════════════════════════════════════════════════════════════
describe("POST /api/checkout — customer association", () => {
  it("guest checkout (no session) succeeds with no customer linked", async () => {
    currentSessionToken = undefined;
    const { status, body } = await callCheckout(payload({ items: [{ id: "p6", size: "XS", qty: 1 }] }));
    expect(status).toBe(201);
    const raw = await prisma.order.findUniqueOrThrow({ where: { id: body.id } });
    expect(raw.customerId).toBeNull();
  });

  it("associates the order with the logged-in customer when a session is present", async () => {
    // Use any existing seeded customer; fall back gracefully if none.
    const customer = await prisma.customer.findFirst({ select: { id: true } });
    if (!customer) return; // no seeded customer → nothing to assert (guest covered above)
    currentSessionToken = await createSessionToken(customer.id);
    const { status, body } = await callCheckout(payload({ items: [{ id: "p6", size: "XS", qty: 1 }] }));
    expect(status).toBe(201);
    const raw = await prisma.order.findUniqueOrThrow({ where: { id: body.id } });
    expect(raw.customerId).toBe(customer.id);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// Shipping recompute (§3.2) — verify-plan: sub-R1500 vs >=R1500 + express + collect.
// ═══════════════════════════════════════════════════════════════════════════
describe("POST /api/checkout — shipping recompute (§3.2)", () => {
  it("standard below R1500 → R95", async () => {
    // p6 @ 390 x 1 = 390 < 1500.
    const { body } = await callCheckout(payload({ delivery: "standard", items: [{ id: "p6", size: "XS", qty: 1 }] }));
    expect(body.subtotal).toBe(390);
    expect(body.shipping).toBe(95);
    expect(body.total).toBe(485);
  });

  it("standard at/above R1500 → free (R0)", async () => {
    // p1 @ 1850 x 1 = 1850 >= 1500 → free standard shipping.
    const { body } = await callCheckout(payload({ delivery: "standard", items: [{ id: "p1", size: "XS", qty: 1 }] }));
    expect(body.subtotal).toBe(1850);
    expect(body.shipping).toBe(0);
    expect(body.total).toBe(1850);
  });

  it("express is always R180 (even over R1500)", async () => {
    const { body } = await callCheckout(payload({ delivery: "express", items: [{ id: "p1", size: "XS", qty: 1 }] }));
    expect(body.delivery.id).toBe("express");
    expect(body.shipping).toBe(180);
    expect(body.total).toBe(1850 + 180);
  });

  it("collect is always R0", async () => {
    const { body } = await callCheckout(payload({ delivery: "collect", items: [{ id: "p6", size: "XS", qty: 1 }] }));
    expect(body.delivery.id).toBe("collect");
    expect(body.shipping).toBe(0);
    expect(body.total).toBe(390);
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// Invalid payload → 400 VALIDATION (Zod).
// ═══════════════════════════════════════════════════════════════════════════
describe("POST /api/checkout — payload validation (400 VALIDATION)", () => {
  it("rejects an empty items array", async () => {
    const { status, body } = await callCheckout(payload({ items: [] }));
    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION");
  });

  it("rejects a missing/invalid email", async () => {
    const { status, body } = await callCheckout(payload({ contact: { email: "not-an-email", phone: "x" } }));
    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION");
  });

  it("rejects an unknown delivery option", async () => {
    const { status, body } = await callCheckout(payload({ delivery: "drone" }));
    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION");
  });

  it("rejects an incomplete shipping address", async () => {
    const { status, body } = await callCheckout(payload({ ship: { ...SHIP, city: "" } }));
    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION");
  });

  it("rejects a non-positive line qty", async () => {
    const { status, body } = await callCheckout(payload({ items: [{ id: "p6", size: "XS", qty: 0 }] }));
    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION");
  });

  it("rejects a non-JSON body", async () => {
    const { status, body } = await callCheckout("not json{");
    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION");
  });
});

// ═══════════════════════════════════════════════════════════════════════════
// GET /api/order/:id — confirmation read (§2 shape) + 404.
// ═══════════════════════════════════════════════════════════════════════════
describe("GET /api/order/:id — confirmation read", () => {
  it("returns the created order in §2 shape", async () => {
    const { body: created } = await callCheckout(payload({ delivery: "express", items: [{ id: "p6", size: "XS", qty: 1 }] }));
    const { status, body } = await callGetOrder(created.id);

    expect(status).toBe(200);
    expect(body.id).toBe(created.id);
    expect(body.status).toBe("confirmed");
    expect(body.contact).toEqual(CONTACT);
    expect(body.ship).toEqual(SHIP);
    expect(body.delivery).toMatchObject({ id: "express", price: 180 });
    expect(body.subtotal).toBe(390);
    expect(body.shipping).toBe(180);
    expect(body.total).toBe(570);
    expect(body.items[0]).toMatchObject({ productId: "p6", size: "XS", qty: 1, price: 390 });
  });

  it("returns 404 NOT_FOUND for an unknown order id", async () => {
    const { status, body } = await callGetOrder("SM-00000-nope");
    expect(status).toBe(404);
    expect(body.error.code).toBe("NOT_FOUND");
  });

  it("hides an order from a stranger without the access cookie (same 404 as unknown)", async () => {
    const { body: created } = await callCheckout(payload({ items: [{ id: "p6", size: "XS", qty: 1 }] }));
    const { status, body } = await callGetOrder(created.id, null);
    expect(status).toBe(404);
    expect(body.error.code).toBe("NOT_FOUND");
    expect(JSON.stringify(body)).not.toContain(CONTACT.email);
  });

  it("hides an order from another shopper's access cookie", async () => {
    const { body: a } = await callCheckout(payload({ items: [{ id: "p6", size: "XS", qty: 1 }] }));
    const { body: b } = await callCheckout(payload({ items: [{ id: "p6", size: "S", qty: 1 }] }));
    const { status } = await callGetOrder(a.id, orderAccessCookies.get(b.id));
    expect(status).toBe(404);
  });

  it("rejects a forged access cookie", async () => {
    const { body: created } = await callCheckout(payload({ items: [{ id: "p6", size: "XS", qty: 1 }] }));
    const { status } = await callGetOrder(created.id, "not-a-real-token");
    expect(status).toBe(404);
  });

  it("issues order ids that are not short sequential numbers", async () => {
    const { body: created } = await callCheckout(payload({ items: [{ id: "p6", size: "XS", qty: 1 }] }));
    expect(created.id).toMatch(/^SM-[0-9A-HJKMNP-TV-Z]{10}$/);
  });
});
