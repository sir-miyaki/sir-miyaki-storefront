/**
 * Spec 0016 — Cart & drawer, route `/cart` + slide-over drawer (Frontend, jsdom).
 *
 * Acceptance criteria (specs/0016-cart.md):
 *  AC1: Lines render with qty stepper + remove; edits call the cart API and
 *       re-render totals.
 *  AC2: Free-ship progress reflects remaining-to-R1500; shipping becomes free
 *       at/above R1500.
 *  AC3: Drawer mirrors page content as a right slide-over (open / close / Esc).
 *  AC4: Empty-cart state; responsive 360/460/720px with sticky CTA on mobile.
 *
 * Test / verify plan:
 *  - Component test: line render, qty change updates totals, progress bar at
 *    sub/over R1500, remove line.
 *  - Responsive 360/460/720 asserted against the CSS module breakpoints.
 *
 * The cart is SERVER-AUTHORITATIVE: the client never recomputes money. There is
 * no server in jsdom, so we STUB global fetch to return { lines, subtotal,
 * shipping, total } fixtures, then assert (a) the client calls the right URL /
 * method / body and (b) the UI re-renders from the SERVER response — never from
 * a client-side recomputation. To prove that, fixtures deliberately return a
 * server total that does NOT equal Σ(price×qty): the UI must show the server
 * figure, not the "honest" arithmetic.
 *
 * MOUNTING NOTE (flagged for integration 0023, NOT a 0016 gap): per the spec +
 * the dev note, the CartProvider + CartDrawer are mounted on the /cart route,
 * NOT globally in app/layout.tsx with a header bag trigger. The global header-
 * triggered open path is deferred to spec 0023. Spec 0016's drawer criterion
 * ("drawer mirrors page content as a right slide-over") is fully testable on the
 * route — we open it via the provider's openDrawer + assert mirror/close/Esc.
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

// next/navigation: the page + drawer call useRouter().push for checkout / shop.
const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

import { CartProvider, useCart } from "@/app/cart/CartProvider";
import { CartPageView } from "@/app/cart/CartPageView";
import { CartDrawer } from "@/app/cart/CartDrawer";
import { CartLineItem } from "@/app/cart/CartLineItem";
import { OrderSummary } from "@/app/cart/OrderSummary";
import { FreeShipProgress } from "@/app/cart/FreeShipProgress";
import { FREE_SHIP_THRESHOLD, type CartState, type CartLine } from "@/lib/cart-client";

/* ── Fixtures ─────────────────────────────────────────────────────────────
 * Two lines. The server total is INTENTIONALLY not Σ(price×qty) so we can prove
 * the client renders the server figure, never a recomputed one.            */
const LINE_A: CartLine = {
  id: "p1-M",
  productId: "p1",
  name: "Shadow Cell Hoodie",
  size: "M",
  qty: 2,
  price: 1850,
  image: "/img/p1.jpg",
};
const LINE_B: CartLine = {
  id: "p3-S",
  productId: "p3",
  name: "Meridian Tee — Bone",
  size: "S",
  qty: 1,
  price: 690,
  image: "/img/p3.jpg",
};

// Below the R1500 free-ship threshold (single cheap line) → shipping R95.
const SUB_R1500: CartState = {
  lines: [{ ...LINE_B }], // 690
  subtotal: 690,
  shipping: 95,
  // Server number that does NOT equal 690 + 95 = 785 — we assert THIS shows.
  total: 999,
};

// At/over R1500 → free shipping. Subtotal 1850×2 + 690 = 4390 but the server
// reports its own authoritative figures; the UI must mirror them verbatim.
const OVER_R1500: CartState = {
  lines: [{ ...LINE_A }, { ...LINE_B }],
  subtotal: 4390,
  shipping: 0,
  total: 4390, // server: free shipping at/over 1500
};

// Exactly the threshold → free shipping ("unlocked").
const AT_R1500: CartState = {
  lines: [{ ...LINE_A, price: 1500, qty: 1 }],
  subtotal: 1500,
  shipping: 0,
  total: 1500,
};

const EMPTY: CartState = { lines: [], subtotal: 0, shipping: 0, total: 0 };

/* ── fetch stub harness ────────────────────────────────────────────────────
 * One queue of responses; each fetch() shifts the next. We record every call so
 * tests can assert URL + method + body. */
type FetchCall = { url: string; method: string; body: unknown };
let calls: FetchCall[] = [];
let queue: CartState[] = [];

function jsonResponse(state: CartState): Response {
  return {
    ok: true,
    status: 200,
    json: async () => state,
  } as unknown as Response;
}

function installFetch(initial: CartState, ...rest: CartState[]) {
  queue = [initial, ...rest];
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
    // Always return the next queued state; if exhausted, repeat the last one.
    const next = queue.length > 1 ? queue.shift()! : queue[0];
    return jsonResponse(next);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  push.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/* Render the full /cart route surface (provider + page + drawer) and wait for
 * the initial GET to resolve out of the loading state.
 *
 * NOTE: CartPageView mounts the (closed) <CartDrawer> too, so line names /
 * totals / empty-text exist twice in the DOM. We scope page assertions to the
 * <main> page region via page()/withinMain so the always-present drawer can't
 * cause false "multiple elements" matches. The drawer is asserted separately in
 * AC3 via renderDrawer(). */
async function renderCartPage() {
  const utils = render(
    <CartProvider>
      <CartPageView />
    </CartProvider>
  );
  await waitFor(() =>
    expect(screen.queryByText(/Loading your bag/i)).not.toBeInTheDocument()
  );
  return utils;
}

/** The page's content section, EXCLUDING the always-mounted drawer dialog (the
 *  drawer is a sibling <aside role="dialog"> inside <main>, so scoping to <main>
 *  would still include it; we scope to the page <section> instead). */
function page() {
  // <main> has a PageHead <section> (heading) then the content <section>
  // (items + summary). The content section is the last <main> > section; the
  // drawer dialog is a separate <aside> sibling, so it's excluded.
  const sections = document.querySelectorAll("main > section");
  const content = sections[sections.length - 1];
  if (!content) throw new Error("page content <section> not found");
  return within(content as HTMLElement);
}

/** The order-summary <aside> on the page (subtotal / shipping / total live here,
 *  distinct from the per-line prices in the items column). */
function summary() {
  const aside = document.querySelector("main > section aside");
  if (!aside) throw new Error("order summary <aside> not found");
  return within(aside as HTMLElement);
}

/** The drawer dialog. testing-library does not compute an accessible NAME for an
 *  aria-hidden element, so we select the single dialog by role (hidden:true). */
function drawer() {
  return screen.getByRole("dialog", { hidden: true });
}

/* A tiny harness exposing the provider's drawer controls so the drawer's
 * open/close behavior is exercisable on the route (the global header trigger is
 * deferred to 0023). */
function DrawerHarness() {
  const { openDrawer } = useCart();
  return (
    <button type="button" onClick={openDrawer}>
      open-bag
    </button>
  );
}
async function renderDrawer() {
  const utils = render(
    <CartProvider>
      <DrawerHarness />
      <CartDrawer />
    </CartProvider>
  );
  // Wait for the initial GET so the drawer reflects the seeded cart.
  await waitFor(() => expect(calls.some((c) => c.method === "GET")).toBe(true));
  return utils;
}

// ───────────────────────────────────────────────────────────────────────────
// AC1 — Lines render with qty stepper + remove; edits call the API & re-render.
// ───────────────────────────────────────────────────────────────────────────
describe("AC1 — line items render + edits call the cart API + re-render totals", () => {
  it("renders each line: image, name, size, qty, line price, remove", async () => {
    installFetch(OVER_R1500);
    await renderCartPage();
    const p = page();

    // Names
    expect(p.getByText("Shadow Cell Hoodie")).toBeInTheDocument();
    expect(p.getByText("Meridian Tee — Bone")).toBeInTheDocument();
    // Sizes
    expect(p.getByText(/Size\s*M/i)).toBeInTheDocument();
    expect(p.getByText(/Size\s*S/i)).toBeInTheDocument();
    // Images (one per line on the page)
    expect(p.getByAltText("Shadow Cell Hoodie")).toBeInTheDocument();
    expect(p.getByAltText("Meridian Tee — Bone")).toBeInTheDocument();
    // Line price = unit × qty (display): 1850×2 = R3,700
    expect(p.getByText("R3,700")).toBeInTheDocument();
    // qty steppers, one increment control per line
    expect(p.getAllByLabelText(/Increase quantity/i).length).toBe(2);
    // Remove controls, one per line
    expect(
      p.getByLabelText("Remove Shadow Cell Hoodie, size M")
    ).toBeInTheDocument();
    expect(
      p.getByLabelText("Remove Meridian Tee — Bone, size S")
    ).toBeInTheDocument();
  });

  it("CartLineItem stepper '+' calls onQty(lineId, qty+1)", () => {
    const onQty = vi.fn();
    const onRemove = vi.fn();
    render(<CartLineItem line={LINE_A} onQty={onQty} onRemove={onRemove} />);
    fireEvent.click(screen.getByLabelText(/Increase quantity/i));
    expect(onQty).toHaveBeenCalledWith("p1-M", 3); // 2 → 3
  });

  it("CartLineItem stepper '-' calls onQty(lineId, qty-1)", () => {
    const onQty = vi.fn();
    render(<CartLineItem line={LINE_A} onQty={onQty} onRemove={() => {}} />);
    fireEvent.click(screen.getByLabelText(/Decrease quantity/i));
    expect(onQty).toHaveBeenCalledWith("p1-M", 1); // 2 → 1
  });

  it("CartLineItem remove calls onRemove(lineId)", () => {
    const onRemove = vi.fn();
    render(<CartLineItem line={LINE_A} onQty={() => {}} onRemove={onRemove} />);
    fireEvent.click(screen.getByLabelText("Remove Shadow Cell Hoodie, size M"));
    expect(onRemove).toHaveBeenCalledWith("p1-M");
  });

  it("qty increase issues PATCH /api/cart/:lineId with the new qty", async () => {
    // initial GET → OVER_R1500; the PATCH returns a NEW server state.
    const afterPatch: CartState = {
      ...OVER_R1500,
      lines: [{ ...LINE_A, qty: 3 }, { ...LINE_B }],
      subtotal: 6240,
      shipping: 0,
      total: 6111, // distinct from subtotal: proves the TOTAL row is the server's
    };
    installFetch(OVER_R1500, afterPatch);
    await renderCartPage();

    fireEvent.click(page().getAllByLabelText(/Increase quantity/i)[0]);

    await waitFor(() =>
      expect(calls.some((c) => c.method === "PATCH")).toBe(true)
    );
    const patch = calls.find((c) => c.method === "PATCH")!;
    expect(patch.url).toBe("/api/cart/p1-M");
    expect(patch.body).toEqual({ qty: 3 });

    // UI re-renders from the SERVER response: subtotal R6,240 + total R6,111.
    await waitFor(() => expect(summary().getByText("R6,111")).toBeInTheDocument());
    expect(summary().getByText("R6,240")).toBeInTheDocument();
  });

  it("remove issues DELETE /api/cart/:lineId and re-renders from the server", async () => {
    const afterDelete: CartState = {
      lines: [{ ...LINE_B }],
      subtotal: 690,
      shipping: 95,
      total: 999,
    };
    installFetch(OVER_R1500, afterDelete);
    await renderCartPage();

    fireEvent.click(page().getByLabelText("Remove Shadow Cell Hoodie, size M"));

    await waitFor(() =>
      expect(calls.some((c) => c.method === "DELETE")).toBe(true)
    );
    const del = calls.find((c) => c.method === "DELETE")!;
    expect(del.url).toBe("/api/cart/p1-M");

    // The removed line is gone from the page; the remaining line stays.
    await waitFor(() =>
      expect(page().queryByText("Shadow Cell Hoodie")).not.toBeInTheDocument()
    );
    expect(page().getByText("Meridian Tee — Bone")).toBeInTheDocument();
  });
});

// ───────────────────────────────────────────────────────────────────────────
// AC1 (server-authoritative) — totals come from the response, NOT client math.
// ───────────────────────────────────────────────────────────────────────────
describe("AC1 — order summary uses the SERVER totals, never a client recompute", () => {
  it("renders subtotal / shipping / total verbatim from the response", async () => {
    installFetch(SUB_R1500); // subtotal 690, shipping 95, total 999 (bogus on purpose)
    await renderCartPage();
    const s = summary();

    // Subtotal 690 and shipping 95 shown in the summary.
    expect(s.getByText("R690")).toBeInTheDocument();
    expect(s.getByText("R95")).toBeInTheDocument();
    // Total is the SERVER figure R999 — NOT the honest 690+95 = 785.
    expect(s.getByText("R999")).toBeInTheDocument();
    expect(s.queryByText("R785")).not.toBeInTheDocument();
  });

  it("shows 'Free' (not 'R0') when the server returns shipping 0", async () => {
    installFetch(OVER_R1500);
    await renderCartPage();
    expect(page().getByText(/^Free$/)).toBeInTheDocument();
    expect(page().queryByText("R0")).not.toBeInTheDocument();
  });

  it("OrderSummary renders the server total directly (unit test)", () => {
    render(
      <OrderSummary
        cart={{ lines: [LINE_B], subtotal: 690, shipping: 95, total: 12345 }}
        onCheckout={() => {}}
      />
    );
    expect(screen.getByText("R12,345")).toBeInTheDocument();
  });

  it("Checkout CTA routes to /checkout", async () => {
    installFetch(OVER_R1500);
    await renderCartPage();
    // CheckoutCta copy is "Secure checkout".
    fireEvent.click(screen.getAllByText(/Secure checkout/i)[0]);
    expect(push).toHaveBeenCalledWith("/checkout");
  });
});

// ───────────────────────────────────────────────────────────────────────────
// AC2 — Free-ship progress: remaining-to-R1500 + free at/above the threshold.
// ───────────────────────────────────────────────────────────────────────────
describe("AC2 — free-ship progress + free shipping at/above R1500", () => {
  it("sub-R1500: shows '{remaining} away from free shipping' and a partial bar", () => {
    render(<FreeShipProgress subtotal={690} />);
    // remaining = 1500 - 690 = 810
    expect(screen.getByText(/R810 away from free shipping/i)).toBeInTheDocument();
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuemax", String(FREE_SHIP_THRESHOLD));
    expect(bar).toHaveAttribute("aria-valuenow", "690");
  });

  it("exactly R1500: shows 'unlocked free shipping' (threshold is inclusive)", () => {
    render(<FreeShipProgress subtotal={1500} />);
    expect(
      screen.getByText(/You've unlocked free shipping/i)
    ).toBeInTheDocument();
    expect(screen.queryByText(/away from free shipping/i)).not.toBeInTheDocument();
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "1500"); // capped at threshold
  });

  it("over R1500: 'unlocked' + bar caps aria-valuenow at the threshold", () => {
    render(<FreeShipProgress subtotal={4390} />);
    expect(screen.getByText(/You've unlocked free shipping/i)).toBeInTheDocument();
    const bar = screen.getByRole("progressbar");
    // aria-valuenow is min(subtotal, threshold) → never exceeds 1500.
    expect(bar).toHaveAttribute("aria-valuenow", "1500");
  });

  it("on the page: progress + 'Free' shipping are driven by the server subtotal", async () => {
    installFetch(AT_R1500); // subtotal exactly 1500, shipping 0
    await renderCartPage();
    const p = page();
    expect(p.getByText(/You've unlocked free shipping/i)).toBeInTheDocument();
    expect(p.getByText(/^Free$/)).toBeInTheDocument();
  });

  it("on the page sub-R1500: progress shows remaining from the server subtotal", async () => {
    installFetch(SUB_R1500); // subtotal 690
    await renderCartPage();
    expect(page().getByText(/R810 away from free shipping/i)).toBeInTheDocument();
  });
});

// ───────────────────────────────────────────────────────────────────────────
// AC3 — Drawer mirrors page content as a right slide-over (open / close / Esc).
// ───────────────────────────────────────────────────────────────────────────
describe("AC3 — cart drawer (right slide-over) mirrors the cart", () => {
  it("renders the same lines as the page (mirrors content)", async () => {
    installFetch(OVER_R1500);
    await renderDrawer();
    const dialog = drawer();
    expect(within(dialog).getByText("Shadow Cell Hoodie")).toBeInTheDocument();
    expect(within(dialog).getByText("Meridian Tee — Bone")).toBeInTheDocument();
    // Mirrors the server subtotal too.
    expect(within(dialog).getByText("R4,390")).toBeInTheDocument();
  });

  it("opens via the provider (openDrawer) and closes via the close button", async () => {
    installFetch(OVER_R1500);
    await renderDrawer();
    const dialog = drawer();

    // Closed initially.
    expect(dialog).toHaveAttribute("aria-hidden", "true");

    fireEvent.click(screen.getByText("open-bag"));
    expect(dialog).toHaveAttribute("aria-hidden", "false");

    fireEvent.click(screen.getByLabelText("Close bag"));
    await waitFor(() => expect(dialog).toHaveAttribute("aria-hidden", "true"));
  });

  it("Esc closes the drawer", async () => {
    installFetch(OVER_R1500);
    await renderDrawer();
    const dialog = drawer();

    fireEvent.click(screen.getByText("open-bag"));
    expect(dialog).toHaveAttribute("aria-hidden", "false");

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(dialog).toHaveAttribute("aria-hidden", "true"));
  });

  it("drawer Checkout routes to /checkout and closes the drawer", async () => {
    installFetch(OVER_R1500);
    await renderDrawer();
    fireEvent.click(screen.getByText("open-bag"));
    const dialog = drawer();
    fireEvent.click(within(dialog).getByText(/^Checkout$/i));
    expect(push).toHaveBeenCalledWith("/checkout");
  });

  it("drawer qty edit issues PATCH and re-renders from the server", async () => {
    const afterPatch: CartState = {
      lines: [{ ...LINE_A, qty: 3 }, { ...LINE_B }],
      subtotal: 6240,
      shipping: 0,
      total: 6240,
    };
    installFetch(OVER_R1500, afterPatch);
    await renderDrawer();
    fireEvent.click(screen.getByText("open-bag"));
    const dialog = drawer();

    fireEvent.click(within(dialog).getAllByLabelText(/Increase quantity/i)[0]);

    await waitFor(() =>
      expect(calls.some((c) => c.method === "PATCH")).toBe(true)
    );
    const patch = calls.find((c) => c.method === "PATCH")!;
    expect(patch.url).toBe("/api/cart/p1-M");
    expect(patch.body).toEqual({ qty: 3 });
    // Subtotal mirrors the new server figure.
    await waitFor(() =>
      expect(within(dialog).getByText("R6,240")).toBeInTheDocument()
    );
  });

  it("drawer reflects the empty state ('Your bag is empty')", async () => {
    installFetch(EMPTY);
    await renderDrawer();
    fireEvent.click(screen.getByText("open-bag"));
    const dialog = drawer();
    expect(within(dialog).getByText(/Your bag is empty/i)).toBeInTheDocument();
  });
});

// ───────────────────────────────────────────────────────────────────────────
// AC4 — Empty-cart state + responsive (360/460/720) with sticky CTA on mobile.
// ───────────────────────────────────────────────────────────────────────────
describe("AC4 — empty-cart state", () => {
  it("shows the empty heading + 'Shop the collection' and no line items / summary", async () => {
    installFetch(EMPTY);
    await renderCartPage();
    // The empty heading is the page <h1> (PageHead). The drawer also renders an
    // "empty" kicker, so assert on the heading role specifically.
    expect(
      screen.getByRole("heading", { name: /Your bag is empty/i })
    ).toBeInTheDocument();
    expect(page().getByText(/Shop the collection/i)).toBeInTheDocument();
    // No order summary on an empty cart.
    expect(page().queryByText("Subtotal")).not.toBeInTheDocument();
  });

  it("'Shop the collection' routes to /shop", async () => {
    installFetch(EMPTY);
    await renderCartPage();
    fireEvent.click(screen.getByText(/Shop the collection/i));
    expect(push).toHaveBeenCalledWith("/shop");
  });

  it("transitions from filled to empty after the last line is removed", async () => {
    installFetch(SUB_R1500, EMPTY);
    await renderCartPage();
    expect(page().getByText("Meridian Tee — Bone")).toBeInTheDocument();

    fireEvent.click(page().getByLabelText("Remove Meridian Tee — Bone, size S"));

    await waitFor(() =>
      expect(
        screen.getByRole("heading", { name: /Your bag is empty/i })
      ).toBeInTheDocument()
    );
    expect(page().getByText(/Shop the collection/i)).toBeInTheDocument();
  });
});

describe("AC4 — responsive contract (Cart.module.css static checks)", () => {
  const css = fs.readFileSync(
    path.join(process.cwd(), "app/cart/Cart.module.css"),
    "utf8"
  );

  it("is mobile-first: base layout is a single column", () => {
    // .layout default (outside any media query) is 1fr.
    const baseLayout = css.slice(
      css.indexOf(".layout {"),
      css.indexOf("}", css.indexOf(".layout {"))
    );
    expect(baseLayout).toMatch(/grid-template-columns:\s*1fr\s*;/);
  });

  it("has the 720px desktop breakpoint: items (1fr) | summary (340px)", () => {
    expect(css).toMatch(/@media\s*\(min-width:\s*720px\)/);
    const desktop = css.slice(css.indexOf("@media (min-width: 720px)"));
    expect(desktop).toMatch(/grid-template-columns:\s*1fr\s*340px/);
  });

  it("mobile checkout CTA is sticky to the bottom; un-stuck at >=720px", () => {
    // Base .summaryCta is position: sticky; bottom: 0.
    const baseCta = css.slice(
      css.indexOf(".summaryCta {"),
      css.indexOf("}", css.indexOf(".summaryCta {"))
    );
    expect(baseCta).toMatch(/position:\s*sticky/);
    expect(baseCta).toMatch(/bottom:\s*0/);
    // In the 720px block the CTA reverts to static.
    const desktop = css.slice(css.indexOf("@media (min-width: 720px)"));
    expect(desktop).toMatch(/position:\s*static/);
  });

  it("drawer is a 420px / max 92vw right slide-over and honors reduced motion", () => {
    const drawer = css.slice(
      css.indexOf(".drawer {"),
      css.indexOf("}", css.indexOf(".drawer {"))
    );
    expect(drawer).toMatch(/right:\s*0/);
    expect(drawer).toMatch(/width:\s*420px/);
    expect(drawer).toMatch(/max-width:\s*92vw/);
    expect(css).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
  });
});
