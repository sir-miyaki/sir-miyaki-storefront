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

import { CartProvider } from "@/app/cart/CartProvider";
import { CheckoutPageView } from "@/app/checkout/CheckoutPageView";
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

/* Render the /checkout route surface (provider + view) and wait past loading. */
async function renderCheckout(cart: CartState = SUB_R1500) {
  installFetch({ cart });
  const utils = render(
    <CartProvider>
      <CheckoutPageView />
    </CartProvider>
  );
  await waitFor(() =>
    expect(screen.queryByText(/Loading checkout/i)).not.toBeInTheDocument()
  );
  return utils;
}

/** The sticky order-summary aside. */
function summary() {
  const aside = document.querySelector("main aside");
  if (!aside) throw new Error("order summary <aside> not found");
  return within(aside as HTMLElement);
}

/* Fill + submit the Contact step. */
function fillContact(email = "shopper@example.com", phone = "+27 82 000 0000") {
  if (email) fireEvent.change(screen.getByPlaceholderText("you@email.com"), { target: { value: email } });
  if (phone) fireEvent.change(screen.getByPlaceholderText("+27 82 000 0000"), { target: { value: phone } });
  fireEvent.click(screen.getByText(/Continue to shipping/i));
}

/* Fill + submit the Shipping step (delivery defaults to standard). */
function fillShipping() {
  fireEvent.change(screen.getByPlaceholderText("First"), { target: { value: "Lebo" } });
  fireEvent.change(screen.getByPlaceholderText("Last"), { target: { value: "Mahlangu" } });
  fireEvent.change(screen.getByPlaceholderText("12 Fox Street, Maboneng"), { target: { value: "12 Fox Street" } });
  fireEvent.change(screen.getByPlaceholderText("Johannesburg"), { target: { value: "Johannesburg" } });
  fireEvent.change(screen.getByPlaceholderText("2094"), { target: { value: "2094" } });
  fireEvent.change(screen.getByPlaceholderText("Gauteng"), { target: { value: "Gauteng" } });
  fireEvent.click(screen.getByText(/Continue to payment/i));
}

/* Fill the Payment (card) step. */
function fillCard(card = "4111 1111 1111 1111") {
  fireEvent.change(screen.getByPlaceholderText("As printed on card"), { target: { value: "L Mahlangu" } });
  fireEvent.change(screen.getByPlaceholderText("0000 0000 0000 0000"), { target: { value: card } });
  fireEvent.change(screen.getByPlaceholderText("MM / YY"), { target: { value: "12 / 28" } });
  fireEvent.change(screen.getByPlaceholderText("123"), { target: { value: "123" } });
}

// ───────────────────────────────────────────────────────────────────────────
// AC1 — Stepper advances with per-step inline validation.
// ───────────────────────────────────────────────────────────────────────────
describe("AC1 — stepper advances only when each step validates", () => {
  it("contact: empty email/phone block advance and show inline 'Required'", async () => {
    await renderCheckout();
    // Shipping step is not yet active.
    expect(screen.queryByPlaceholderText("First")).not.toBeInTheDocument();
    fireEvent.click(screen.getByText(/Continue to shipping/i));
    // Inline errors; still on contact (no shipping fields).
    expect(screen.getAllByText("Required").length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByPlaceholderText("First")).not.toBeInTheDocument();
  });

  it("contact: malformed email (no @) is rejected with 'Enter a valid email'", async () => {
    await renderCheckout();
    fireEvent.change(screen.getByPlaceholderText("you@email.com"), { target: { value: "notanemail" } });
    fireEvent.change(screen.getByPlaceholderText("+27 82 000 0000"), { target: { value: "0820000000" } });
    fireEvent.click(screen.getByText(/Continue to shipping/i));
    expect(screen.getByText("Enter a valid email")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("First")).not.toBeInTheDocument();
  });

  it("contact: valid email + phone advances to the shipping step", async () => {
    await renderCheckout();
    fillContact();
    expect(screen.getByPlaceholderText("First")).toBeInTheDocument();
  });

  it("shipping: missing required address fields block advance to payment", async () => {
    await renderCheckout();
    fillContact();
    // Click continue with all address fields empty.
    fireEvent.click(screen.getByText(/Continue to payment/i));
    // Six required address fields → six inline errors; payment not active yet.
    expect(screen.getAllByText("Required").length).toBeGreaterThanOrEqual(6);
    expect(screen.queryByPlaceholderText("As printed on card")).not.toBeInTheDocument();
  });

  it("shipping: complete address advances to the payment step", async () => {
    await renderCheckout();
    fillContact();
    fillShipping();
    expect(screen.getByPlaceholderText("As printed on card")).toBeInTheDocument();
  });
});

// ───────────────────────────────────────────────────────────────────────────
// AC1 — Delivery choice updates the summary shipping (the core money rule).
// ───────────────────────────────────────────────────────────────────────────
describe("AC1 — delivery option drives the summary shipping line", () => {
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

  it("on the page: selecting Express updates the summary shipping to R180", async () => {
    await renderCheckout(SUB_R1500);
    fillContact();
    // Standard is default → summary shows R95.
    expect(summary().getByText("R95")).toBeInTheDocument();
    // Pick Express.
    fireEvent.click(screen.getByText("Express — overnight"));
    await waitFor(() => expect(summary().getByText("R180")).toBeInTheDocument());
    // Total recomputes: 690 + 180 = R870.
    expect(summary().getByText("R870")).toBeInTheDocument();
  });

  it("on the page: selecting Collect makes shipping Free (R0)", async () => {
    await renderCheckout(SUB_R1500);
    fillContact();
    fireEvent.click(screen.getByText("Collect — Maboneng studio"));
    await waitFor(() => expect(summary().getByText(/^Free$/)).toBeInTheDocument());
    // Total = subtotal only (690). R690 appears as the line price, the subtotal
    // row, AND the total row — all three must read R690 once Collect is chosen.
    expect(summary().getAllByText("R690").length).toBeGreaterThanOrEqual(2);
  });

  it("on the page: standard at/above R1500 shows Free standard shipping", async () => {
    await renderCheckout(OVER_R1500);
    fillContact();
    // Standard default + subtotal 1850 ≥ 1500 → Free.
    expect(summary().getByText(/^Free$/)).toBeInTheDocument();
  });
});

// ───────────────────────────────────────────────────────────────────────────
// AC1 — Order summary reflects the server cart totals (lines + subtotal).
// ───────────────────────────────────────────────────────────────────────────
describe("AC1 — order summary mirrors the server cart", () => {
  it("renders each server cart line (name + size) and the subtotal", async () => {
    await renderCheckout(SUB_R1500);
    const s = summary();
    expect(s.getByText("Meridian Tee — Bone")).toBeInTheDocument();
    expect(s.getByText(/Size\s*S/i)).toBeInTheDocument();
    // R690 shows as both the line price and the subtotal row (single line cart).
    expect(s.getAllByText("R690").length).toBeGreaterThanOrEqual(2);
  });

  it("empty server cart shows the 'Nothing to check out' state", async () => {
    await renderCheckout(EMPTY);
    expect(
      screen.getByRole("heading", { name: /Nothing to check out/i })
    ).toBeInTheDocument();
    expect(screen.getByText(/Back to the collection/i)).toBeInTheDocument();
  });
});

// ───────────────────────────────────────────────────────────────────────────
// AC2 / AC4 — Place → checkout seam with correct payload (NO card) → route.
// ───────────────────────────────────────────────────────────────────────────
describe("AC2 + AC4 — place order calls the seam with {contact,ship,delivery,items} and NO card fields", () => {
  it("submits the correct payload shape and routes to /order/:id on success", async () => {
    const spy = stubCreateCheckout((payload) => ({ ...payload, id: "SM-10456", status: "confirmed" }));
    await renderCheckout(SUB_R1500);
    fillContact("shopper@example.com", "+27 82 000 0000");
    fillShipping();
    fillCard();
    fireEvent.click(screen.getByText(/^Pay /i));

    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    const payload = spy.mock.calls[0][0] as Record<string, unknown>;

    // Exact top-level shape: contact, ship, delivery, items — and nothing else.
    expect(Object.keys(payload).sort()).toEqual(["contact", "delivery", "items", "ship"]);
    expect(payload.contact).toEqual({ email: "shopper@example.com", phone: "+27 82 000 0000" });
    expect(payload.ship).toEqual({
      first: "Lebo",
      last: "Mahlangu",
      addr: "12 Fox Street",
      city: "Johannesburg",
      code: "2094",
      province: "Gauteng",
    });
    // Delivery is the option ID (a string), not the full object.
    expect(payload.delivery).toBe("standard");
    // Items are identity + qty only (server recomputes price/totals).
    expect(payload.items).toEqual([{ id: "p3", size: "S", qty: 1 }]);

    // Routed to the confirmation page with the returned id.
    await waitFor(() => expect(push).toHaveBeenCalledWith("/order/SM-10456"));
  });

  it("AC4: the submit payload contains NO card data anywhere", async () => {
    const spy = stubCreateCheckout((payload) => ({ ...payload, id: "SM-10456", status: "confirmed" }));
    await renderCheckout(SUB_R1500);
    fillContact();
    fillShipping();
    // Enter real-looking card data — it must never leave the client.
    fillCard("4242 4242 4242 4242");
    fireEvent.click(screen.getByText(/^Pay /i));

    await waitFor(() => expect(spy).toHaveBeenCalledTimes(1));
    const serialized = JSON.stringify(spy.mock.calls[0][0]);
    // None of the card values nor card field keys appear in the payload.
    expect(serialized).not.toMatch(/4242/);
    expect(serialized).not.toMatch(/cvv/i);
    expect(serialized).not.toMatch(/card/i);
    expect(serialized).not.toMatch(/exp/i);
    expect(serialized).not.toMatch(/123/); // the CVV value
  });

  it("does NOT submit if the card fields are empty (entry-only but still validated)", async () => {
    const spy = stubCreateCheckout((payload) => ({ ...payload, id: "SM-1", status: "confirmed" }));
    await renderCheckout(SUB_R1500);
    fillContact();
    fillShipping();
    // Click Pay without filling card fields.
    fireEvent.click(screen.getByText(/^Pay /i));
    expect(screen.getAllByText("Required").length).toBeGreaterThanOrEqual(4);
    expect(spy).not.toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });
});

// ───────────────────────────────────────────────────────────────────────────
// AC3 — Cart cleared after confirmation (each line removed via the cart seam).
// ───────────────────────────────────────────────────────────────────────────
describe("AC3 — cart is cleared after a successful order", () => {
  it("removes each cart line (DELETE /api/cart/:id) before routing away", async () => {
    stubCreateCheckout((payload) => ({ ...payload, id: "SM-10456", status: "confirmed" }));
    await renderCheckout(SUB_R1500); // one line: p3-S
    fillContact();
    fillShipping();
    fillCard();
    fireEvent.click(screen.getByText(/^Pay /i));

    await waitFor(() => expect(push).toHaveBeenCalledWith("/order/SM-10456"));
    // The line was cleared through the cart seam (DELETE /api/cart/p3-S).
    const del = calls.find((c) => c.method === "DELETE" && c.url === "/api/cart/p3-S");
    expect(del).toBeTruthy();
  });
});

// ───────────────────────────────────────────────────────────────────────────
// AC2 (negative) — server rejection surfaces inline, never crashes / routes.
// ───────────────────────────────────────────────────────────────────────────
describe("AC2 negative — server rejection surfaces an inline error without crashing", () => {
  it("409 SOLD_OUT: shows the server message, stays on checkout, no navigation", async () => {
    stubCreateCheckout(() => {
      throw new CheckoutError('Size "M" sold out before the order could be confirmed.', 409, "SOLD_OUT");
    });
    await renderCheckout(SUB_R1500);
    fillContact();
    fillShipping();
    fillCard();
    fireEvent.click(screen.getByText(/^Pay /i));

    await waitFor(() =>
      expect(screen.getByText(/sold out before the order could be confirmed/i)).toBeInTheDocument()
    );
    expect(push).not.toHaveBeenCalled();
    // Still on the payment step (card field present) — no crash.
    expect(screen.getByPlaceholderText("0000 0000 0000 0000")).toBeInTheDocument();
    // The Pay CTA is re-enabled for a retry.
    expect(screen.getByText(/^Pay /i)).toBeInTheDocument();
  });

  it("400 VALIDATION: surfaces the message inline and does not navigate", async () => {
    stubCreateCheckout(() => {
      throw new CheckoutError("Unknown delivery option.", 400, "VALIDATION");
    });
    await renderCheckout(SUB_R1500);
    fillContact();
    fillShipping();
    fillCard();
    fireEvent.click(screen.getByText(/^Pay /i));

    await waitFor(() =>
      expect(screen.getByText(/Unknown delivery option/i)).toBeInTheDocument()
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("a generic/unknown failure shows a graceful fallback message", async () => {
    stubCreateCheckout(() => {
      throw new Error("network down");
    });
    await renderCheckout(SUB_R1500);
    fillContact();
    fillShipping();
    fillCard();
    fireEvent.click(screen.getByText(/^Pay /i));

    await waitFor(() =>
      expect(screen.getByText(/network down|couldn.t place your order/i)).toBeInTheDocument()
    );
    expect(push).not.toHaveBeenCalled();
  });
});

// ───────────────────────────────────────────────────────────────────────────
// placeOrder seam contract (unit) — payload passthrough + error normalization.
// ───────────────────────────────────────────────────────────────────────────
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
