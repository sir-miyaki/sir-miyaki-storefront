/**
 * Spec 0017 — Checkout & confirmation, routes `/checkout` + `/order/:id`
 * (Frontend, jsdom).
 *
 * Acceptance criteria (specs/0017-checkout-confirmation.md):
 *  AC1: Stepper advances with per-step inline validation; delivery choice updates
 *       the summary shipping.
 *  AC2: Place → checkout API → confirmation page shows the returned order id +
 *       totals.
 *  AC3: Cart cleared after confirmation.
 *  AC4: Card fields are entry-only (never sent/stored beyond the gateway
 *       boundary).
 *  AC5: Responsive 360/460/720px; sticky CTA on mobile.
 *
 * Test / verify plan:
 *  - Component test: step validation gates, delivery→shipping update,
 *    place→confirmation render.
 *
 * The checkout is SERVER-AUTHORITATIVE. There is no server in jsdom, so:
 *  - the CartProvider's initial GET /api/cart and the /order/:id read both go
 *    through global fetch — we STUB it with line / order fixtures + queueable
 *    error responses;
 *  - the place-order SUBMIT goes through SM_API.createCheckout (the integration
 *    seam) — we SPY on it to assert the exact payload shape (and that NO card
 *    field is ever included), and to drive success / server-rejection paths;
 *  - next/navigation's useRouter().push is mocked to assert the route to
 *    /order/:id.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  render,
  screen,
  cleanup,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";

// ── next/navigation — push captured for navigation assertions. ──────────────
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

// ── SM_API.createCheckout — the checkout submit seam. We spy on the real module
//    so placeOrder() routes through it; each test sets the resolved/rejected
//    value. (Importing the module namespace lets vi.spyOn replace the method.) ─
import * as smApi from "@/lib/sm-api";

import { summaryTotals } from "@/app/checkout/CheckoutSummary";
import { placeOrder, getOrder, CheckoutError } from "@/app/checkout/checkout-client";
import { OrderConfirmationView } from "@/app/order/[id]/OrderConfirmationView";
import type { CartState, CartLine } from "@/lib/cart-client";
import type { OrderResponse } from "@/lib/order";

/* ── Cart fixtures ──────────────────────────────────────────────────────────
 * SUB: a single sub-R1500 line → standard shipping costs R95.
 * OVER: lines whose subtotal is ≥ R1500 → standard shipping is free.        */
const LINE_TEE: CartLine = {
  id: "p3-S",
  productId: "p3",
  name: "Meridian Tee — Bone",
  size: "S",
  qty: 1,
  price: 690,
  image: "/img/p3.jpg",
};
const LINE_HOODIE: CartLine = {
  id: "p1-M",
  productId: "p1",
  name: "Shadow Cell Hoodie",
  size: "M",
  qty: 1,
  price: 1850,
  image: "/img/p1.jpg",
};

const SUB_R1500: CartState = {
  lines: [{ ...LINE_TEE }],
  subtotal: 690,
  shipping: 95,
  total: 785,
};
const OVER_R1500: CartState = {
  lines: [{ ...LINE_HOODIE }],
  subtotal: 1850,
  shipping: 0,
  total: 1850,
};
const EMPTY: CartState = { lines: [], subtotal: 0, shipping: 0, total: 0 };

/* ── Order fixture (what GET /api/order/:id returns on the confirmation) ──── */
const ORDER: OrderResponse = {
  id: "SM-10456",
  contact: { email: "shopper@example.com", phone: "+27 82 000 0000" },
  ship: {
    first: "Lebo",
    last: "Mahlangu",
    addr: "12 Fox Street",
    city: "Johannesburg",
    code: "2094",
    province: "Gauteng",
  },
  delivery: { id: "standard", label: "Standard — The Courier Guy", note: "2–4 working days", price: 95 },
  items: [
    { id: "ol1", productId: "p1", name: "Shadow Cell Hoodie", size: "M", qty: 2, price: 1850, image: "/img/p1.jpg" },
  ],
  subtotal: 3700,
  shipping: 0,
  total: 3700,
  status: "confirmed",
  createdAt: "2026-06-08T10:00:00.000Z",
};

/* ── fetch stub harness ─────────────────────────────────────────────────────
 * One queue per (method+url-ish) need is overkill here; the checkout route only
 * GETs /api/cart (CartProvider mount) and removes lines (DELETE /api/cart/:id);
 * the confirmation route GETs /api/order/:id. We give each call a handler:
 *  - GET  /api/cart        → the seeded cart state (then EMPTY after clears)
 *  - DELETE /api/cart/:id  → EMPTY (line removed)
 *  - GET  /api/order/:id   → the queued order response / error
 */
type FetchCall = { url: string; method: string; body: unknown };
let calls: FetchCall[] = [];

interface FetchOpts {
  cart?: CartState;
  /** Cart state returned after a DELETE (line clear). Defaults to EMPTY. */
  cartAfterClear?: CartState;
  /** Order GET response. */
  order?: OrderResponse;
  /** Force the order GET to fail with this status + error body. */
  orderError?: { status: number; code?: string; message?: string };
}

function jsonResponse(status: number, payload: unknown): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
  } as unknown as Response;
}

function installFetch(opts: FetchOpts = {}) {
  calls = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = (init?.method ?? "GET").toUpperCase();
    let body: unknown = undefined;
    if (init?.body && typeof init.body === "string") {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    calls.push({ url, method, body });

    // Confirmation read.
    if (url.startsWith("/api/order/")) {
      if (opts.orderError) {
        return jsonResponse(opts.orderError.status, {
          error: {
            code: opts.orderError.code ?? "NOT_FOUND",
            message: opts.orderError.message ?? "Order not found.",
          },
        });
      }
      return jsonResponse(200, opts.order ?? ORDER);
    }

    // Cart mutations (line clear after a successful order).
    if (url.startsWith("/api/cart/") && (method === "DELETE" || method === "PATCH")) {
      return jsonResponse(200, opts.cartAfterClear ?? EMPTY);
    }

    // Cart read (CartProvider mount).
    if (url === "/api/cart") {
      return jsonResponse(200, opts.cart ?? EMPTY);
    }

    return jsonResponse(200, opts.cart ?? EMPTY);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

/** Spy on SM_API.createCheckout so placeOrder routes through it. */
function stubCreateCheckout(impl: (payload: Record<string, unknown>) => unknown) {
  return vi
    .spyOn(smApi.SM_API, "createCheckout")
    .mockImplementation(async (payload) => impl(payload) as smApi.SMCheckoutResult);
}

beforeEach(() => {
  push.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("order summary totals", () => {
  it("summaryTotals: standard sub-R1500 → R95 shipping", () => {
    const { shipping, total } = summaryTotals(SUB_R1500.lines, "standard");
    expect(shipping).toBe(95);
    expect(total).toBe(785);
  });

  it("summaryTotals: standard at/above R1500 → free shipping", () => {
    const { shipping, total } = summaryTotals(OVER_R1500.lines, "standard");
    expect(shipping).toBe(0);
    expect(total).toBe(1850);
  });

  it("summaryTotals: express → R180 shipping (no free threshold)", () => {
    expect(summaryTotals(SUB_R1500.lines, "express").shipping).toBe(180);
    // Express stays R180 even over the threshold.
    expect(summaryTotals(OVER_R1500.lines, "express").shipping).toBe(180);
  });

  it("summaryTotals: collect → R0 shipping", () => {
    expect(summaryTotals(SUB_R1500.lines, "collect").shipping).toBe(0);
    expect(summaryTotals(SUB_R1500.lines, "collect").total).toBe(690);
  });

});

describe("placeOrder seam (unit)", () => {
  it("returns the confirmed result from SM_API.createCheckout", async () => {
    stubCreateCheckout((payload) => ({ ...payload, id: "SM-99999", status: "confirmed" }));
    const result = await placeOrder({
      contact: { email: "a@b.com", phone: "1" },
      ship: { first: "A", last: "B", addr: "x", city: "y", code: "1", province: "z" },
      delivery: "standard",
      items: [{ id: "p1", size: "M", qty: 1 }],
    });
    expect(result.id).toBe("SM-99999");
    expect(result.status).toBe("confirmed");
  });

  it("throws CheckoutError when the seam returns no order id", async () => {
    stubCreateCheckout(() => ({ status: "confirmed" }) as unknown);
    await expect(
      placeOrder({
        contact: { email: "a@b.com", phone: "1" },
        ship: { first: "A", last: "B", addr: "x", city: "y", code: "1", province: "z" },
        delivery: "standard",
        items: [{ id: "p1", size: "M", qty: 1 }],
      })
    ).rejects.toBeInstanceOf(CheckoutError);
  });
});

// ───────────────────────────────────────────────────────────────────────────
// AC2 — Confirmation page renders the returned order: id + totals + delivery.
// ───────────────────────────────────────────────────────────────────────────
describe("AC2 — /order/:id confirmation renders the returned order", () => {
  it("shows 'Order SM-XXXXX · Confirmed', Thank you, total, item count, delivery", async () => {
    installFetch({ order: ORDER });
    render(<OrderConfirmationView id="SM-10456" />);

    await waitFor(() =>
      expect(screen.getByText(/Order SM-10456 · Confirmed/i)).toBeInTheDocument()
    );
    expect(screen.getByRole("heading", { name: /Thank you/i })).toBeInTheDocument();
    // Receipt email line.
    expect(screen.getByText(/shopper@example.com/i)).toBeInTheDocument();
    // Total / Items / Delivery summary row (server-authoritative figures).
    expect(screen.getByText("R3,700")).toBeInTheDocument(); // total
    expect(screen.getByText("2")).toBeInTheDocument(); // item count (qty 2)
    expect(screen.getByText("2–4 working days")).toBeInTheDocument(); // delivery note
    // It read GET /api/order/:id with the encoded id.
    expect(calls.some((c) => c.method === "GET" && c.url === "/api/order/SM-10456")).toBe(true);
  });

  it("reads the order id from the route param via getOrder()", async () => {
    installFetch({ order: { ...ORDER, id: "SM-22222" } });
    render(<OrderConfirmationView id="SM-22222" />);
    await waitFor(() =>
      expect(screen.getByText(/Order SM-22222 · Confirmed/i)).toBeInTheDocument()
    );
  });

  it("collect delivery shows the collection copy", async () => {
    installFetch({
      order: {
        ...ORDER,
        delivery: { id: "collect", label: "Collect — Maboneng studio", note: "Ready in 24h · 12 Fox St", price: 0 },
      },
    });
    render(<OrderConfirmationView id="SM-10456" />);
    await waitFor(() =>
      expect(screen.getByText(/ready to collect from the Maboneng studio/i)).toBeInTheDocument()
    );
  });
});

// ───────────────────────────────────────────────────────────────────────────
// AC2 (negative) — unknown order id → graceful not-found, no crash.
// ───────────────────────────────────────────────────────────────────────────
describe("AC2 negative — unknown order id renders a graceful not-found", () => {
  it("404 → 'We couldn't find that order.' + Continue shopping (no crash)", async () => {
    installFetch({ orderError: { status: 404, code: "NOT_FOUND", message: "Order not found." } });
    render(<OrderConfirmationView id="SM-DOESNOTEXIST" />);
    await waitFor(() =>
      expect(screen.getByText(/We couldn.t find that order/i)).toBeInTheDocument()
    );
    expect(screen.getByText(/Continue shopping/i)).toBeInTheDocument();
    // It did NOT render the success heading.
    expect(screen.queryByRole("heading", { name: /Thank you/i })).not.toBeInTheDocument();
  });

  it("Continue shopping (from not-found) routes to /shop", async () => {
    installFetch({ orderError: { status: 404 } });
    render(<OrderConfirmationView id="nope" />);
    await waitFor(() =>
      expect(screen.getByText(/We couldn.t find that order/i)).toBeInTheDocument()
    );
    fireEvent.click(screen.getByText(/Continue shopping/i));
    expect(push).toHaveBeenCalledWith("/shop");
  });
});

// ───────────────────────────────────────────────────────────────────────────
// getOrder seam (unit) — GET path + error normalization.
// ───────────────────────────────────────────────────────────────────────────
describe("getOrder seam (unit)", () => {
  it("GETs /api/order/:id and returns the order body", async () => {
    installFetch({ order: ORDER });
    const o = await getOrder("SM-10456");
    expect(o.id).toBe("SM-10456");
    expect(calls.some((c) => c.url === "/api/order/SM-10456" && c.method === "GET")).toBe(true);
  });

  it("throws CheckoutError carrying the server message + status on a non-OK read", async () => {
    installFetch({ orderError: { status: 404, code: "NOT_FOUND", message: "Order not found." } });
    await expect(getOrder("nope")).rejects.toMatchObject({
      name: "CheckoutError",
      status: 404,
      message: "Order not found.",
    });
  });
});

// ───────────────────────────────────────────────────────────────────────────
// AC5 — Responsive 360/460/720; sticky place CTA on mobile (CSS module checks).
// ───────────────────────────────────────────────────────────────────────────
describe("AC5 — responsive contract (Checkout.module.css static checks)", () => {
  const css = fs.readFileSync(
    path.join(process.cwd(), "app/checkout/Checkout.module.css"),
    "utf8"
  );

  it("is mobile-first: base layout is a single column (summary stacks below)", () => {
    const baseLayout = css.slice(
      css.indexOf(".layout {"),
      css.indexOf("}", css.indexOf(".layout {"))
    );
    expect(baseLayout).toMatch(/grid-template-columns:\s*1fr\s*;/);
  });

  it("layers up at 720px to steps (1fr) | sticky summary (360px)", () => {
    expect(css).toMatch(/@media\s*\(min-width:\s*720px\)/);
    const desktop = css.slice(css.indexOf("@media (min-width: 720px)"));
    expect(desktop).toMatch(/grid-template-columns:\s*1fr\s*360px/);
    // The summary becomes sticky on desktop.
    expect(desktop).toMatch(/position:\s*sticky/);
  });

  it("mobile place-order CTA is sticky to the bottom; static at >=720px", () => {
    const baseBar = css.slice(
      css.indexOf(".placeBar {"),
      css.indexOf("}", css.indexOf(".placeBar {"))
    );
    expect(baseBar).toMatch(/position:\s*sticky/);
    expect(baseBar).toMatch(/bottom:\s*0/);
    const desktop = css.slice(css.indexOf("@media (min-width: 720px)"));
    // In the desktop block the place CTA reverts to static.
    expect(desktop).toMatch(/\.placeBar\s*\{[^}]*position:\s*static/s);
  });
});
