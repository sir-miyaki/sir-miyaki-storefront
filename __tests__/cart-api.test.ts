/**
 * Spec 0007 — Cart API (Backend).
 *
 * Adversarial acceptance suite for the stateless, server-recomputed cart:
 *   GET    /api/cart                      → { lines, subtotal, shipping, total }  (?delivery= previews shipping)
 *   POST   /api/cart   { productId, size, qty } → add/increment (de-dupe)
 *   PATCH  /api/cart/:lineId  { qty }     → set qty (0 removes); re-checks stock
 *   DELETE /api/cart/:lineId              → remove the line
 *
 * Drives the route handlers directly. The cart is stateless: line identities
 * persist in the httpOnly `sm_cart` cookie. To exercise multi-step flows we
 * thread the Set-Cookie of one response into the Cookie header of the next
 * request (per the stateless design). Tests file only — never edits impl.
 *
 * Seed facts (TEST DB sir_miyaki_test):
 *   p1 price 1850; size M stock 8, size L stock 0.
 *   p6 price 390; size M stock 8 (SM_SIZES: XS5 S2 M8 L0 XL3).
 *   p4 soldOut (every variant stock 0).
 *   Shipping: free >= R1500 standard else R95; express R180; collect R0.
 *
 * Cross-checks (read-only): BACKEND.md §2 (recompute), §3.2 shipping,
 *   §3.4 inventory, §3.6 de-dupe, §3.3 drop phase; designs/components/data.jsx
 *   (SM_CONFIG.api.cart); prisma/seed.ts.
 */
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/db";
import { GET as getCart, POST as postCart } from "@/app/api/cart/route";
import { PATCH as patchCart, DELETE as deleteCart } from "@/app/api/cart/[lineId]/route";

const BASE = "http://test.local/api/cart";
const DB_URL = process.env.DATABASE_URL || "";

// ── Cookie threading helpers ──────────────────────────────────────────────────
// Each call accepts the prior response's Set-Cookie and returns the new one, so a
// test can chain operations exactly as a browser would (stateless cart design).

/** Extract the sm_cart cookie value (name=value pair) from a NextResponse. */
function cookieFrom(res: { headers: Headers }): string | undefined {
  const setCookie = res.headers.get("set-cookie");
  if (!setCookie) return undefined;
  // "sm_cart=...; Path=/; HttpOnly; ..." → grab the leading name=value
  const first = setCookie.split(/,(?=[^ ;]+=)/)[0]; // tolerate multiple cookies
  const pair = first.split(";")[0].trim();
  return pair.startsWith("sm_cart=") ? pair : undefined;
}

function withCookie(url: string, cookie?: string, init?: Omit<RequestInit, "signal">): NextRequest {
  const headers = new Headers(init?.headers);
  if (cookie) headers.set("cookie", cookie);
  return new NextRequest(url, { ...init, headers });
}

async function callGet(cookie?: string, query = "") {
  const res = await getCart(withCookie(`${BASE}${query}`, cookie));
  return { status: res.status, body: await res.json(), cookie: cookieFrom(res) ?? cookie };
}

async function callPost(
  payload: unknown,
  cookie?: string,
  query = "",
) {
  const res = await postCart(
    withCookie(`${BASE}${query}`, cookie, {
      method: "POST",
      body: typeof payload === "string" ? payload : JSON.stringify(payload),
    }),
  );
  return { status: res.status, body: await res.json(), cookie: cookieFrom(res) ?? cookie };
}

async function callPatch(lineId: string, payload: unknown, cookie?: string, query = "") {
  const res = await patchCart(
    withCookie(`${BASE}/${lineId}${query}`, cookie, {
      method: "PATCH",
      body: typeof payload === "string" ? payload : JSON.stringify(payload),
    }),
    { params: Promise.resolve({ lineId }) },
  );
  return { status: res.status, body: await res.json(), cookie: cookieFrom(res) ?? cookie };
}

async function callDelete(lineId: string, cookie?: string) {
  const res = await deleteCart(withCookie(`${BASE}/${lineId}`, cookie, { method: "DELETE" }), {
    params: Promise.resolve({ lineId }),
  });
  return { status: res.status, body: await res.json(), cookie: cookieFrom(res) ?? cookie };
}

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
// AC1 — Add → line appears; adding same product+size increments qty (de-dupe).
// ─────────────────────────────────────────────────────────────────────────────
describe("AC1 — add creates a line; same product+size increments (de-dupe)", () => {
  it("POST adds a line; response carries the { lines, subtotal, shipping, total } shape", async () => {
    const { status, body } = await callPost({ productId: "p1", size: "M", qty: 1 });
    expect(status).toBe(200);
    expect(Array.isArray(body.lines)).toBe(true);
    expect(body.lines).toHaveLength(1);
    expect(body).toHaveProperty("subtotal");
    expect(body).toHaveProperty("shipping");
    expect(body).toHaveProperty("total");

    const line = body.lines[0];
    expect(line.id).toBe("p1-M"); // de-dupe key = productId-size
    expect(line.productId).toBe("p1");
    expect(line.size).toBe("M");
    expect(line.qty).toBe(1);
    expect(line.price).toBe(1850); // catalogue price, not client-supplied
    expect(typeof line.name).toBe("string");
    expect(typeof line.image).toBe("string");
  });

  it("adding the SAME productId+size increments qty on ONE line (no duplicate line)", async () => {
    const first = await callPost({ productId: "p1", size: "M", qty: 1 });
    const second = await callPost({ productId: "p1", size: "M", qty: 2 }, first.cookie);

    expect(second.status).toBe(200);
    expect(second.body.lines).toHaveLength(1); // still a single line
    expect(second.body.lines[0].id).toBe("p1-M");
    expect(second.body.lines[0].qty).toBe(3); // 1 + 2 incremented
  });

  it("adding a DIFFERENT size of the same product creates a SEPARATE line", async () => {
    const a = await callPost({ productId: "p1", size: "M", qty: 1 });
    const b = await callPost({ productId: "p1", size: "XL", qty: 1 }, a.cookie);
    expect(b.body.lines).toHaveLength(2);
    expect(b.body.lines.map((l: { id: string }) => l.id).sort()).toEqual(["p1-M", "p1-XL"]);
  });

  it("adding a different product creates a separate line", async () => {
    const a = await callPost({ productId: "p1", size: "M", qty: 1 });
    const b = await callPost({ productId: "p6", size: "M", qty: 1 }, a.cookie);
    expect(b.body.lines).toHaveLength(2);
    expect(b.body.lines.map((l: { productId: string }) => l.productId).sort()).toEqual(["p1", "p6"]);
  });

  it("GET reflects the persisted cart on a follow-up request (cookie-backed state)", async () => {
    const add = await callPost({ productId: "p6", size: "M", qty: 2 });
    const get = await callGet(add.cookie);
    expect(get.status).toBe(200);
    expect(get.body.lines).toHaveLength(1);
    expect(get.body.lines[0].id).toBe("p6-M");
    expect(get.body.lines[0].qty).toBe(2);
  });

  it("GET with no cart cookie → empty cart (no lines, subtotal 0)", async () => {
    const { status, body } = await callGet();
    expect(status).toBe(200);
    expect(body.lines).toEqual([]);
    expect(body.subtotal).toBe(0);
    // Shipping is the §3.2 standard figure for subtotal 0 (< R1500 → R95); the
    // empty cart simply has nothing to ship yet. Total = subtotal + shipping.
    expect(body.total).toBe(body.subtotal + body.shipping);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC2 — Totals recomputed server-side; client-sent prices ignored.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC2 — totals recomputed server-side; client price ignored", () => {
  it("subtotal = catalogue price × qty (p6 390 × 2 = 780), NOT client math", async () => {
    const { body } = await callPost({ productId: "p6", size: "M", qty: 2 });
    expect(body.lines[0].price).toBe(390);
    expect(body.subtotal).toBe(780);
  });

  it("a client-supplied price field is ignored — the line price is the catalogue price", async () => {
    // Attacker sends price:1 hoping for a cheap order; server overrides from DB.
    const { body } = await callPost({ productId: "p1", size: "M", qty: 1, price: 1 });
    expect(body.lines[0].price).toBe(1850);
    expect(body.subtotal).toBe(1850);
    expect(body.total).toBe(1850); // 1850 >= 1500 → free standard shipping
  });

  it("a client-supplied subtotal/total/shipping is ignored — server recomputes", async () => {
    const { body } = await callPost({
      productId: "p6",
      size: "M",
      qty: 1,
      subtotal: 999999,
      shipping: 0,
      total: 0,
    });
    expect(body.subtotal).toBe(390); // 390 × 1
    expect(body.shipping).toBe(95); // < R1500 → R95
    expect(body.total).toBe(485);
  });

  it("total = subtotal + shipping on every response", async () => {
    const { body } = await callPost({ productId: "p6", size: "M", qty: 3 });
    expect(body.subtotal).toBe(1170);
    expect(body.shipping).toBe(95);
    expect(body.total).toBe(body.subtotal + body.shipping);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC3 — Stock enforced on add + qty bump; over-stock rejected (standard shape).
// ─────────────────────────────────────────────────────────────────────────────
describe("AC3 — per-variant stock enforced on add + increment", () => {
  it("qty greater than available stock → 409 INSUFFICIENT_STOCK with error envelope", async () => {
    // p1 size M stock = 8.
    const { status, body } = await callPost({ productId: "p1", size: "M", qty: 9 });
    expect(status).toBe(409);
    expect(body).toHaveProperty("error");
    expect(body.error.code).toBe("INSUFFICIENT_STOCK");
    expect(typeof body.error.message).toBe("string");
    expect(body.error.message).toMatch(/Only\s+8\s+left/i); // "Only N left"
    expect(body).not.toHaveProperty("lines");
  });

  it("adding exactly the available stock (8) succeeds", async () => {
    const { status, body } = await callPost({ productId: "p1", size: "M", qty: 8 });
    expect(status).toBe(200);
    expect(body.lines[0].qty).toBe(8);
  });

  it("incrementing PAST stock via a second add is rejected against the RESULTING qty", async () => {
    // 5 + 5 = 10 > stock 8 → reject; the cart stays at the prior qty.
    const first = await callPost({ productId: "p1", size: "M", qty: 5 });
    expect(first.status).toBe(200);
    const second = await callPost({ productId: "p1", size: "M", qty: 5 }, first.cookie);
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("INSUFFICIENT_STOCK");

    // The earlier line was not mutated by the rejected bump.
    const get = await callGet(first.cookie);
    expect(get.body.lines[0].qty).toBe(5);
  });

  it("two adds that together stay within stock (5 + 3 = 8) succeed and increment", async () => {
    const first = await callPost({ productId: "p1", size: "M", qty: 5 });
    const second = await callPost({ productId: "p1", size: "M", qty: 3 }, first.cookie);
    expect(second.status).toBe(200);
    expect(second.body.lines[0].qty).toBe(8);
  });

  it("sold-out SIZE (p1 size L, stock 0) → 409 SOLD_OUT", async () => {
    const { status, body } = await callPost({ productId: "p1", size: "L", qty: 1 });
    expect(status).toBe(409);
    expect(body.error.code).toBe("SOLD_OUT");
    expect(body).not.toHaveProperty("lines");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC4 — Sold-out / non-live product rejected on add (drop phase §3.3 / §3.4).
// ─────────────────────────────────────────────────────────────────────────────
describe("AC4 — sold-out / non-purchasable product rejected on add", () => {
  it("p4 (soldOut product, all variants 0) → 409 NOT_PURCHASABLE", async () => {
    const { status, body } = await callPost({ productId: "p4", size: "M", qty: 1 });
    expect(status).toBe(409);
    expect(body.error.code).toBe("NOT_PURCHASABLE");
    expect(body).not.toHaveProperty("lines");
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC5 — PATCH/DELETE update totals; shipping reflects the R1500 threshold.
// ─────────────────────────────────────────────────────────────────────────────
describe("AC5a — PATCH sets qty, re-checks stock, recomputes totals", () => {
  it("PATCH sets a new qty and recomputes the subtotal/total", async () => {
    const add = await callPost({ productId: "p6", size: "M", qty: 1 });
    const patch = await callPatch("p6-M", { qty: 3 }, add.cookie);
    expect(patch.status).toBe(200);
    expect(patch.body.lines[0].qty).toBe(3);
    expect(patch.body.subtotal).toBe(1170); // 390 × 3
    expect(patch.body.shipping).toBe(95);
    expect(patch.body.total).toBe(1265);
  });

  it("PATCH qty=0 removes the line", async () => {
    const add = await callPost({ productId: "p6", size: "M", qty: 2 });
    const patch = await callPatch("p6-M", { qty: 0 }, add.cookie);
    expect(patch.status).toBe(200);
    expect(patch.body.lines).toHaveLength(0);
    expect(patch.body.subtotal).toBe(0);
    expect(patch.body.total).toBe(patch.body.subtotal + patch.body.shipping);
  });

  it("PATCH above available stock → 409 INSUFFICIENT_STOCK (re-checks stock)", async () => {
    const add = await callPost({ productId: "p1", size: "M", qty: 1 });
    const patch = await callPatch("p1-M", { qty: 9 }, add.cookie); // stock 8
    expect(patch.status).toBe(409);
    expect(patch.body.error.code).toBe("INSUFFICIENT_STOCK");
    expect(patch.body.error.message).toMatch(/Only\s+8\s+left/i);

    // line unchanged on rejection
    const get = await callGet(add.cookie);
    expect(get.body.lines[0].qty).toBe(1);
  });

  it("PATCH an unknown lineId → 404 NOT_FOUND", async () => {
    const { status, body } = await callPatch("p1-M", { qty: 2 }); // no cart cookie
    expect(status).toBe(404);
    expect(body.error.code).toBe("NOT_FOUND");
  });

  it("PATCH with bad input (negative qty) → 400 VALIDATION", async () => {
    const add = await callPost({ productId: "p6", size: "M", qty: 1 });
    const { status, body } = await callPatch("p6-M", { qty: -1 }, add.cookie);
    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION");
  });
});

describe("AC5b — DELETE removes the line and recomputes totals", () => {
  it("DELETE removes the targeted line; remaining lines + totals recomputed", async () => {
    const a = await callPost({ productId: "p1", size: "M", qty: 1 });
    const b = await callPost({ productId: "p6", size: "M", qty: 1 }, a.cookie);
    expect(b.body.lines).toHaveLength(2);

    const del = await callDelete("p1-M", b.cookie);
    expect(del.status).toBe(200);
    expect(del.body.lines).toHaveLength(1);
    expect(del.body.lines[0].id).toBe("p6-M");
    expect(del.body.subtotal).toBe(390);
    expect(del.body.total).toBe(485); // 390 + 95
  });

  it("DELETE the last line empties the cart (zeroed totals)", async () => {
    const a = await callPost({ productId: "p6", size: "M", qty: 1 });
    const del = await callDelete("p6-M", a.cookie);
    expect(del.body.lines).toHaveLength(0);
    expect(del.body.subtotal).toBe(0);
    expect(del.body.total).toBe(del.body.subtotal + del.body.shipping);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// AC5c — Shipping reflects the R1500 threshold + express/collect previews (§3.2).
// ─────────────────────────────────────────────────────────────────────────────
describe("AC5c — shipping recompute across the R1500 boundary + delivery previews", () => {
  it("subtotal BELOW R1500 → R95 standard shipping (3 × 390 = 1170)", async () => {
    const { body } = await callPost({ productId: "p6", size: "M", qty: 3 });
    expect(body.subtotal).toBe(1170);
    expect(body.shipping).toBe(95);
    expect(body.total).toBe(1265);
  });

  it("subtotal AT/ABOVE R1500 → free standard shipping (4 × 390 = 1560)", async () => {
    const { body } = await callPost({ productId: "p6", size: "M", qty: 4 });
    expect(body.subtotal).toBe(1560);
    expect(body.shipping).toBe(0);
    expect(body.total).toBe(1560);
  });

  it("crossing the threshold via a qty bump flips shipping from R95 to free", async () => {
    const first = await callPost({ productId: "p6", size: "M", qty: 3 }); // 1170 → R95
    expect(first.body.shipping).toBe(95);
    const bumped = await callPost({ productId: "p6", size: "M", qty: 1 }, first.cookie); // 1560 → free
    expect(bumped.body.subtotal).toBe(1560);
    expect(bumped.body.shipping).toBe(0);
  });

  it("exactly R1500 subtotal → free (boundary inclusive); one product line at 1850 is free", async () => {
    const { body } = await callPost({ productId: "p1", size: "M", qty: 1 }); // 1850 >= 1500
    expect(body.subtotal).toBe(1850);
    expect(body.shipping).toBe(0);
  });

  it("?delivery=express previews R180 shipping regardless of subtotal", async () => {
    const add = await callPost({ productId: "p6", size: "M", qty: 1 }); // 390
    const get = await callGet(add.cookie, "?delivery=express");
    expect(get.body.subtotal).toBe(390);
    expect(get.body.shipping).toBe(180);
    expect(get.body.total).toBe(570);
  });

  it("?delivery=express stays R180 even when subtotal exceeds R1500", async () => {
    const add = await callPost({ productId: "p6", size: "M", qty: 4 }); // 1560
    const get = await callGet(add.cookie, "?delivery=express");
    expect(get.body.shipping).toBe(180); // express is flat, never free
    expect(get.body.total).toBe(1740);
  });

  it("?delivery=collect previews R0 shipping", async () => {
    const add = await callPost({ productId: "p6", size: "M", qty: 1 });
    const get = await callGet(add.cookie, "?delivery=collect");
    expect(get.body.shipping).toBe(0);
    expect(get.body.total).toBe(390);
  });

  it("default delivery (no query) is standard — the cart's free-ship-progress figure", async () => {
    const add = await callPost({ productId: "p6", size: "M", qty: 1 });
    const get = await callGet(add.cookie);
    expect(get.body.shipping).toBe(95); // standard, < R1500
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// Verify plan / negative paths — bad input → 400 VALIDATION.
// ─────────────────────────────────────────────────────────────────────────────
describe("Negative — bad POST input → 400 VALIDATION", () => {
  it("missing productId → 400 VALIDATION", async () => {
    const { status, body } = await callPost({ size: "M", qty: 1 });
    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION");
    expect(body.error).toHaveProperty("details");
  });

  it("missing size → 400 VALIDATION", async () => {
    const { status, body } = await callPost({ productId: "p1", qty: 1 });
    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION");
  });

  it("qty zero or negative → 400 VALIDATION (positive int only)", async () => {
    expect((await callPost({ productId: "p1", size: "M", qty: 0 })).status).toBe(400);
    expect((await callPost({ productId: "p1", size: "M", qty: -2 })).status).toBe(400);
  });

  it("non-integer qty → 400 VALIDATION", async () => {
    const { status, body } = await callPost({ productId: "p1", size: "M", qty: 1.5 });
    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION");
  });

  it("non-JSON body → 400 VALIDATION", async () => {
    const { status, body } = await callPost("not json at all");
    expect(status).toBe(400);
    expect(body.error.code).toBe("VALIDATION");
  });

  it("unknown product on add → 404 NOT_FOUND", async () => {
    const { status, body } = await callPost({ productId: "nope", size: "M", qty: 1 });
    expect(status).toBe(404);
    expect(body.error.code).toBe("NOT_FOUND");
  });
});
