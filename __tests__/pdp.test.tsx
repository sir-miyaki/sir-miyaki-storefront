/**
 * Spec 0015 — Product detail (PDP), route `/product/:id`, Frontend, jsdom layer.
 *
 * Acceptance criteria (specs/0015-pdp.md):
 *  AC1: Product renders with variants; sold-out sizes disabled, low-stock dot shown.
 *  AC2: AddToCart label matches drop phase; disabled until a size is chosen (live).
 *  AC3: Adding opens the drawer; same product+size increments qty.
 *  AC4: Accordions + verbatim copy; responsive 360/460/720px.
 *
 * Test / verify plan:
 *  - Component test: phase→label mapping, sold-out size unselectable, add→drawer
 *    line, de-dupe.
 *  - Responsive 360/460/720 asserted against the CSS module breakpoints.
 *
 * Tests render the real <Pdp> client surface directly with ids from the SM_API
 * mock seam:
 *   p1 — Shadow Cell Hoodie (live, lowStock 4, "New" tag)
 *   p3 — Meridian Tee — Bone (live, SALE: price 690 / compareAt 890)
 *   p4 — Cell Division Jacket (soldOut → phase "soldout")
 *   pXX — unknown id → graceful "Piece not found"
 * Every product's sizes come from the shared SM_SIZES grid (the implementation
 * binds SizeSelector to SM_SIZES): XS 5, S 2 (low), M 8, L 0 (sold out), XL 3 (low).
 * Expectations are derived from SM_CATALOGUE / SM_SIZES so the suite can't drift.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import {
  render,
  screen,
  cleanup,
  fireEvent,
  within,
  waitFor,
} from "@testing-library/react";
import type { ReactElement } from "react";
import fs from "node:fs";
import path from "node:path";

// Spec 0023: the PDP now routes add-to-bag through the shared, server-authoritative
// cart (CartProvider → POST /api/cart) and navigates related products via the app
// router. Mock next/navigation, wrap renders in the real <CartProvider>, and stub
// global fetch to serve a small de-duping in-memory cart so the provider's mount
// GET + the add POST resolve in jsdom (no real network). Test file only.
const push = vi.fn();
const refresh = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh, back: vi.fn(), replace: vi.fn() }),
}));

import { Pdp } from "@/app/product/[id]/Pdp";
import { CartProvider } from "@/app/cart/CartProvider";
import { CartDrawer } from "@/app/cart/CartDrawer";
import { SM_CATALOGUE, SM_SIZES, type SMProduct } from "@/lib/sm-api";

/* ── Stateful /api/cart fetch stub (mirrors the server's de-dupe + recompute) ──
   The real cart route is exercised in __tests__/cart-api.test.ts; here we only
   need a faithful-enough fake so the provider + drawer render. Lines key on
   `${productId}-${size}` and increment qty (BACKEND.md §3.6); name/price/image
   come from the seeded catalogue (which matches the DB). */
interface StubLine { id: string; productId: string; name: string; size: string; qty: number; price: number; image: string }
let cartLines: StubLine[] = [];

function recompute() {
  const subtotal = cartLines.reduce((n, l) => n + l.price * l.qty, 0);
  const shipping = subtotal >= 1500 || subtotal === 0 ? (subtotal === 0 ? 95 : 0) : 95;
  return { lines: cartLines, subtotal, shipping, total: subtotal + (subtotal >= 1500 ? 0 : 95) };
}

const cartResponse = () =>
  new Response(JSON.stringify(recompute()), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

beforeEach(() => {
  cartLines = [];
  push.mockReset();
  refresh.mockReset();
  vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input.toString();
    if (!url.includes("/api/cart")) {
      throw new Error(`Unexpected fetch in PDP test: ${url}`);
    }
    const method = (init?.method ?? "GET").toUpperCase();
    if (method === "POST") {
      const body = JSON.parse(String(init?.body ?? "{}")) as { productId: string; size: string; qty?: number };
      const prod = SM_CATALOGUE.find((p) => p.id === body.productId)!;
      const lineId = `${body.productId}-${body.size}`;
      const existing = cartLines.find((l) => l.id === lineId);
      const addQty = body.qty ?? 1;
      if (existing) existing.qty += addQty;
      else cartLines.push({ id: lineId, productId: body.productId, name: prod.name, size: body.size, qty: addQty, price: prod.price, image: prod.image });
      return cartResponse();
    }
    // GET (and any other) → current cart.
    return cartResponse();
  }));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/* ── Fixtures (source of truth = the mock seam, never hard-coded) ─────────── */
const prod = (id: string): SMProduct =>
  SM_CATALOGUE.find((p) => p.id === id)!;

const P1 = prod("p1"); // live, lowStock 4, "New"
const P3 = prod("p3"); // sale: 690 / 890
const P4 = prod("p4"); // sold out

const soldOutSizes = SM_SIZES.filter((s) => s.stock === 0).map((s) => s.label); // ["L"]
const inStockSizes = SM_SIZES.filter((s) => s.stock > 0).map((s) => s.label);
const lowSizes = SM_SIZES.filter((s) => s.stock > 0 && s.stock <= 3); // S(2), XL(3)
const firstInStock = inStockSizes[0]; // "XS"
const secondInStock = inStockSizes[1]; // "S"

// Render <Pdp> inside the shared <CartProvider> (it also mounts the drawer is in
// layout; here the PDP renders its own consumer surface). Wait for the async
// SM_API.getProduct/getProducts (DB registry) to resolve.
// The cart drawer is a sibling mounted by the global layout (spec 0023). Include
// it here so the add→drawer/de-dupe assertions can observe it under one provider.
function withCart(ui: ReactElement) {
  return (
    <CartProvider>
      {ui}
      <CartDrawer />
    </CartProvider>
  );
}

async function renderPdp(id: string) {
  const utils = render(withCart(<Pdp id={id} />));
  await waitFor(() =>
    expect(screen.queryByText(/Loading…/)).not.toBeInTheDocument(),
  );
  return utils;
}

/** Click add-to-bag and wait for the async POST /api/cart + drawer to settle. */
async function clickAdd() {
  fireEvent.click(addBtn());
  await waitFor(() =>
    expect(document.querySelector("aside")).toHaveAttribute("aria-hidden", "false"),
  );
}

// The product title <h1>.
function heading(): HTMLElement {
  return screen.getByRole("heading", { level: 1 });
}

// The AddToCart button is the only button whose label is "Add to bag" /
// "Select a size" / "Sold out". Grab it by its accessible name.
function addBtn(): HTMLButtonElement {
  return screen.getByRole("button", {
    name: /^(Add to bag|Select a size|Sold out)$/,
  }) as HTMLButtonElement;
}

// A size button in the selector, by its label.
function sizeBtn(label: string): HTMLButtonElement {
  return screen.getByRole("button", { name: label }) as HTMLButtonElement;
}

/* ════════════════════════════════════════════════════════════════════════
 * AC1 — Product renders with variants; sold-out sizes disabled, low-stock dot.
 * ════════════════════════════════════════════════════════════════════════ */
describe("AC1 — product renders name / collection / price + variants", () => {
  it("renders the product name (serif h1) and its collection tag", async () => {
    await renderPdp("p1");
    expect(heading()).toHaveTextContent(P1.name);
    // The collection Tag sits in the same info column as the h1. (Related cards
    // may repeat the collection string, so scope to the info column.)
    const info = heading().closest("div")!.parentElement!;
    expect(within(info).getByText(P1.collection)).toBeInTheDocument();
  });

  it("renders the product's ZAR price", async () => {
    await renderPdp("p1");
    // p1 price 1850 → R1,850
    expect(screen.getByText("R1,850")).toBeInTheDocument();
  });

  it("sale product (p3) shows price + struck-through compareAt", async () => {
    expect(P3.compareAt && P3.compareAt > P3.price).toBe(true); // guard fixture
    await renderPdp("p3");
    expect(heading()).toHaveTextContent(P3.name);
    // price 690 → R690 ; compareAt 890 → R890 struck through
    expect(screen.getByText("R690")).toBeInTheDocument();
    const struck = screen.getByText("R890");
    expect(struck).toBeInTheDocument();
    expect(struck).toHaveStyle({ textDecoration: "line-through" });
  });

  it("sold-out sizes are disabled / unselectable", async () => {
    expect(soldOutSizes.length).toBeGreaterThan(0); // guard: L is stock 0
    await renderPdp("p1");
    for (const label of soldOutSizes) {
      expect(sizeBtn(label)).toBeDisabled();
    }
    // In-stock sizes are NOT disabled.
    for (const label of inStockSizes) {
      expect(sizeBtn(label)).not.toBeDisabled();
    }
  });

  it("clicking a sold-out size does not select it (AddToCart stays disabled)", async () => {
    await renderPdp("p1");
    const sold = sizeBtn(soldOutSizes[0]);
    fireEvent.click(sold); // no-op: button is disabled
    expect(addBtn()).toBeDisabled();
    expect(addBtn()).toHaveTextContent("Select a size");
  });

  it("low-stock size shows the 'Only N left' line once selected", async () => {
    await renderPdp("p1");
    const low = lowSizes[0]; // S, stock 2
    fireEvent.click(sizeBtn(low.label));
    expect(
      screen.getByText(`Only ${low.stock} left in ${low.label}`),
    ).toBeInTheDocument();
  });

  it("gallery renders thumbnail buttons + a main image", async () => {
    await renderPdp("p1");
    // image-1 / image-2 thumb buttons exist (image + hoverImage).
    expect(screen.getByRole("button", { name: /View image 1/ })).toBeInTheDocument();
    expect(screen.getAllByRole("img").length).toBeGreaterThan(0);
  });

  it("downloads the main photo first and the thumbnails after it", async () => {
    await renderPdp("p1");
    const thumb = screen.getByRole("button", { name: /View image 1/ }).querySelector("img");
    expect(thumb).toHaveAttribute("fetchpriority", "low");
    const imgs = Array.from(document.querySelectorAll("img"));
    const main = imgs.filter((i) => i.getAttribute("fetchpriority") === "high");
    expect(main).toHaveLength(1);
    expect(main[0].closest("button")).toBeNull();
  });

  it("holds every thumbnail back until layout, never the main photo", async () => {
    await renderPdp("p1");
    const thumbs = screen
      .getAllByRole("button", { name: /View image \d/ })
      .map((b) => b.querySelector("img"));
    expect(thumbs.length).toBeGreaterThan(1);
    for (const t of thumbs) expect(t).toHaveAttribute("loading", "lazy");
    const main = document.querySelector('img[fetchpriority="high"]');
    expect(main).not.toBeNull();
    expect(main).not.toHaveAttribute("loading", "lazy");
  });
});

/* ════════════════════════════════════════════════════════════════════════
 * AC2 — AddToCart label matches drop phase; disabled until size chosen (live).
 * ════════════════════════════════════════════════════════════════════════ */
describe("AC2 — drop-aware AddToCart label + size gating", () => {
  it("live product: label is 'Select a size' and button is disabled before a size", async () => {
    await renderPdp("p1");
    const btn = addBtn();
    expect(btn).toHaveTextContent("Select a size");
    expect(btn).toBeDisabled();
  });

  it("live product: selecting an in-stock size enables 'Add to bag'", async () => {
    await renderPdp("p1");
    fireEvent.click(sizeBtn(firstInStock));
    const btn = addBtn();
    expect(btn).toHaveTextContent("Add to bag");
    expect(btn).not.toBeDisabled();
  });

  it("sold-out product (p4): phase 'soldout' → label 'Sold out', disabled", async () => {
    expect(P4.soldOut).toBe(true); // guard fixture
    await renderPdp("p4");
    const btn = addBtn();
    expect(btn).toHaveTextContent("Sold out");
    expect(btn).toBeDisabled();
  });
});

/* ════════════════════════════════════════════════════════════════════════
 * AC3 — Adding opens the drawer; same product+size increments qty (de-dupe).
 * ════════════════════════════════════════════════════════════════════════ */
describe("AC3 — add → drawer opens; de-dupe increments qty", () => {
  // The drawer <aside> carries aria-hidden; open=true → aria-hidden="false".
  // When closed it's hidden from the a11y tree, so query the DOM node directly
  // (the PDP renders exactly one <aside> — the cart drawer).
  function drawer(): HTMLElement {
    return document.querySelector("aside") as HTMLElement;
  }

  it("drawer is closed (aria-hidden) before any add", async () => {
    await renderPdp("p1");
    expect(drawer()).toHaveAttribute("aria-hidden", "true");
  });

  it("selecting a size + Add opens the drawer with the line", async () => {
    await renderPdp("p1");
    fireEvent.click(sizeBtn(firstInStock));
    await clickAdd();

    const d = drawer();
    expect(d).toHaveAttribute("aria-hidden", "false");
    // The line shows the product name + chosen size.
    expect(within(d).getByText(P1.name)).toBeInTheDocument();
    expect(within(d).getByText(`Size ${firstInStock}`)).toBeInTheDocument();
    // Bag count in the header reads (1).
    expect(within(d).getByRole("heading", { name: /Your bag/ })).toHaveTextContent("(1)");
  });

  it("adding the SAME product+size again increments qty (no duplicate line)", async () => {
    await renderPdp("p1");
    fireEvent.click(sizeBtn(firstInStock));
    await clickAdd(); // qty 1
    // Second add of the same key → server de-dupes to qty 2 on one line.
    fireEvent.click(addBtn());
    await waitFor(() => {
      const d = drawer();
      const line = within(d).getByText(`Size ${firstInStock}`).closest("div")!.parentElement!;
      expect(within(line).getByText("2")).toBeInTheDocument();
    });

    const d = drawer();
    // Still exactly ONE line for this product+size (one "Size XS" label).
    expect(within(d).getAllByText(`Size ${firstInStock}`).length).toBe(1);
    // Header count stays (1) — one distinct line.
    expect(within(d).getByRole("heading", { name: /Your bag/ })).toHaveTextContent("(1)");
  });

  it("a DIFFERENT size of the same product creates a SECOND line (key = id-size)", async () => {
    await renderPdp("p1");
    fireEvent.click(sizeBtn(firstInStock));
    await clickAdd();
    fireEvent.click(sizeBtn(secondInStock));
    fireEvent.click(addBtn());
    await waitFor(() =>
      expect(within(drawer()).getByText(`Size ${secondInStock}`)).toBeInTheDocument(),
    );

    const d = drawer();
    expect(within(d).getByText(`Size ${firstInStock}`)).toBeInTheDocument();
    expect(within(d).getByText(`Size ${secondInStock}`)).toBeInTheDocument();
    // Two distinct lines → header count (2).
    expect(within(d).getByRole("heading", { name: /Your bag/ })).toHaveTextContent("(2)");
  });

  it("respects a multi-qty add via the page QuantityStepper", async () => {
    await renderPdp("p1");
    // Page-level QuantityStepper: increase to 3 before adding.
    const inc = screen.getAllByRole("button", { name: /Increase quantity/ })[0];
    fireEvent.click(inc); // 2
    fireEvent.click(inc); // 3
    fireEvent.click(sizeBtn(firstInStock));
    await clickAdd();

    const d = drawer();
    const line = within(d).getByText(`Size ${firstInStock}`).closest("div")!.parentElement!;
    expect(within(line).getByText("3")).toBeInTheDocument();
  });

  it("page QuantityStepper increments and decrements (clamped at 1)", async () => {
    await renderPdp("p1");
    const stepper = screen.getAllByRole("button", { name: /Increase quantity/ })[0]
      .closest("div")!;
    const dec = within(stepper).getByRole("button", { name: /Decrease quantity/ });
    const inc = within(stepper).getByRole("button", { name: /Increase quantity/ });
    // Starts at 1.
    expect(within(stepper).getByText("1")).toBeInTheDocument();
    fireEvent.click(inc);
    expect(within(stepper).getByText("2")).toBeInTheDocument();
    fireEvent.click(dec);
    expect(within(stepper).getByText("1")).toBeInTheDocument();
    fireEvent.click(dec); // clamp at min 1
    expect(within(stepper).getByText("1")).toBeInTheDocument();
  });
});

/* ════════════════════════════════════════════════════════════════════════
 * AC4 — Accordions + verbatim copy; related products; responsive contract.
 * ════════════════════════════════════════════════════════════════════════ */
describe("AC4 — accordions (verbatim copy) + responsive layout", () => {
  it("renders all three accordion headers (verbatim)", async () => {
    await renderPdp("p1");
    expect(screen.getByText("Materials & care")).toBeInTheDocument();
    expect(screen.getByText("Shipping")).toBeInTheDocument();
    expect(screen.getByText("Returns")).toBeInTheDocument();
  });

  it("'Materials & care' is OPEN by default with verbatim body copy", async () => {
    await renderPdp("p1");
    expect(
      screen.getByText(
        "480gsm organic cotton. Cold wash, dry flat, do not tumble.",
      ),
    ).toBeInTheDocument();
    // Its toggle button reports expanded.
    const matBtn = screen.getByText("Materials & care").closest("button")!;
    expect(matBtn).toHaveAttribute("aria-expanded", "true");
  });

  it("'Shipping' / 'Returns' are collapsed by default and expand on click", async () => {
    await renderPdp("p1");
    const shippingCopy =
      "Free over R1500. The Courier Guy, 2–4 working days nationwide.";
    const returnsCopy =
      "14-day returns on unworn pieces. Drops are final sale.";
    expect(screen.queryByText(shippingCopy)).not.toBeInTheDocument();
    expect(screen.queryByText(returnsCopy)).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Shipping").closest("button")!);
    expect(screen.getByText(shippingCopy)).toBeInTheDocument();

    fireEvent.click(screen.getByText("Returns").closest("button")!);
    expect(screen.getByText(returnsCopy)).toBeInTheDocument();
  });

  it("clicking 'Materials & care' collapses it (toggle)", async () => {
    await renderPdp("p1");
    const matBtn = screen.getByText("Materials & care").closest("button")!;
    expect(matBtn).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(matBtn);
    expect(matBtn).toHaveAttribute("aria-expanded", "false");
    expect(
      screen.queryByText(
        "480gsm organic cotton. Cold wash, dry flat, do not tumble.",
      ),
    ).not.toBeInTheDocument();
  });

  it("renders a related-products rail (other catalogue pieces, current excluded)", async () => {
    await renderPdp("p1");
    expect(screen.getByText("You may also like")).toBeInTheDocument();
    // Up to 4 related; the current product (p1) is NOT among them. DB order is
    // id-asc, matching SM_CATALOGUE, so the first four others are p2..p5.
    const others = SM_CATALOGUE.filter((p) => p.id !== "p1").slice(0, 4);
    expect(others.length).toBeGreaterThan(0);
    for (const r of others) {
      expect(screen.getAllByText(r.name).length).toBeGreaterThan(0);
    }
    // Spec 0023: related cards navigate via the app router (ProductCard onOpen →
    // router.push) rather than a nested <a href>, so clicking one routes to its PDP.
    fireEvent.click(screen.getAllByText(others[0].name)[0]);
    expect(push).toHaveBeenCalledWith(`/product/${others[0].id}`);
  });

  it("has a 'Back to shop' link to /shop", async () => {
    await renderPdp("p1");
    const back = screen
      .getAllByRole("link", { name: /Back to shop/i })
      .find((a) => (a as HTMLAnchorElement).getAttribute("href") === "/shop");
    expect(back).toBeTruthy();
  });

  it("CSS module declares the 360/460/720 responsive contract", () => {
    const css = fs.readFileSync(
      path.join(process.cwd(), "app/product/[id]/Pdp.module.css"),
      "utf8",
    );
    // Mobile-first base: gallery+info stacked (single-column grid).
    expect(css).toMatch(/grid-template-columns:\s*1fr/);
    // 720 → gallery | info side-by-side + sticky info rail.
    expect(css).toMatch(/@media\s*\(min-width:\s*720px\)/);
    expect(css).toMatch(/position:\s*sticky/);
    // Related grid scales 2→3→4 across 460 / 720.
    expect(css).toMatch(/@media\s*\(min-width:\s*460px\)/);
    expect(css).toMatch(/repeat\(2,\s*1fr\)/);
    expect(css).toMatch(/repeat\(3,\s*1fr\)/);
    expect(css).toMatch(/repeat\(4,\s*1fr\)/);
  });
});

/* ════════════════════════════════════════════════════════════════════════
 * Edge — unknown id renders a graceful not-found (no crash).
 * ════════════════════════════════════════════════════════════════════════ */
describe("Edge — unknown product id → graceful not-found", () => {
  it("renders 'Piece not found' + a Back to shop CTA, no throw", async () => {
    await renderPdp("does-not-exist");
    expect(screen.getByText("Piece not found")).toBeInTheDocument();
    // No product title / add button / accordions on the not-found panel.
    expect(
      screen.queryByRole("button", {
        name: /^(Add to bag|Select a size|Sold out)$/,
      }),
    ).not.toBeInTheDocument();
    // Recovery link back to /shop exists.
    const back = screen
      .getAllByRole("link", { name: /Back to shop/i })
      .find((a) => (a as HTMLAnchorElement).getAttribute("href") === "/shop");
    expect(back).toBeTruthy();
  });
});
