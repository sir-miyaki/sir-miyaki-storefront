/**
 * Spec 0014 — Collection (PLP), route `/shop`, Frontend, jsdom layer.
 *
 * Acceptance criteria (specs/0014-collection-plp.md):
 *  AC1: All 11 products render; category counts correct (match `withCounts`).
 *  AC2: In-stock, max-price, sort all filter the visible grid.
 *  AC3: ProductCard: hover-swap, status Tag, low-stock pill, ZAR price (strikethrough on sale).
 *  AC4: Filter rail becomes a drawer/sheet on mobile; responsive 360/460/720px.
 *
 * Verify plan:
 *  - Component test: rendering 11 cards, category filter narrows + counts,
 *    max-price filter, sort order.
 *
 * Tests render the real CollectionPage client component, which binds to the
 * SM_API seam (getProducts() → 11-item SM_CATALOGUE). Counts are derived from
 * `withCounts` / `categoryOf` — never hard-coded — so the suite stays honest if
 * the catalogue changes. The page mounts the rail TWICE (inline + drawer body),
 * so we scope rail assertions to the dialog or use getAllBy* where appropriate.
 */
import { describe, it, expect, afterEach } from "vitest";
import {
  render,
  screen,
  cleanup,
  fireEvent,
  within,
  waitFor,
} from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";

import CollectionPage from "@/app/shop/page";
import { deptOfType } from "@/lib/catalog";
import {
  SM_CATALOGUE,
  SM_PRODUCT_CATEGORIES,
  withCounts,
  categoryOf,
  type SMProduct,
} from "@/lib/sm-api";

afterEach(cleanup);

/* ── Helpers ─────────────────────────────────────────────────────────────── */

// SM_CATALOGUE is the source of truth for expected counts (never hard-code).
const counts = withCounts(SM_PRODUCT_CATEGORIES, SM_CATALOGUE);
const countFor = (value: string) =>
  counts.find((c) => c.value === value)!.count;

// The grid renders ProductCards as <a> elements whose accessible name is the
// product name; count "cards" by counting links that carry a product name.
const productNames = SM_CATALOGUE.map((p) => p.name);
function visibleCards() {
  return screen.queryAllByRole("link").filter((el) => {
    const txt = el.textContent || "";
    return productNames.some((n) => txt.includes(n));
  });
}

// Render and wait for the async getProducts() to populate the grid.
async function renderShop() {
  const utils = render(<CollectionPage />);
  await waitFor(() => expect(visibleCards().length).toBeGreaterThan(0));
  return utils;
}

// The inline rail and the drawer share component markup; the inline rail is the
// FIRST one in the DOM. Scope a query to the inline rail's nearest <aside>.
function inlineRail(): HTMLElement {
  // Category checkbox "Drop 002" exists in the inline rail; grab the first.
  const checks = screen.getAllByLabelText("Drop 002");
  return checks[0].closest("aside, div") as HTMLElement;
}

// Click a category checkbox in the inline (first) rail by its label.
function toggleCategory(label: string) {
  const checks = screen.getAllByLabelText(label);
  fireEvent.click(checks[0]);
}

function toggleAvailability(label: string) {
  const checks = screen.getAllByLabelText(label);
  fireEvent.click(checks[0]);
}

/* ────────────────────────────────────────────────────────────────────────
 * AC1 — All 11 products render + category counts match withCounts.
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC1 — full catalogue renders + correct category counts", () => {
  it("renders all 11 catalogue products as cards", async () => {
    await renderShop();
    expect(SM_CATALOGUE.length).toBe(11); // guards the fixture itself
    expect(visibleCards().length).toBe(11);
    for (const name of productNames) {
      expect(screen.getAllByText(name).length).toBeGreaterThan(0);
    }
  });

  it("masthead shows 'Shop all — 11 pieces' and 'The Collection'", async () => {
    await renderShop();
    expect(
      screen.getByText(`Shop all — ${SM_CATALOGUE.length} pieces`),
    ).toBeInTheDocument();
    expect(screen.getByText("The Collection")).toBeInTheDocument();
  });

  it("result count reads '11 results' on initial load", async () => {
    await renderShop();
    expect(screen.getByText("11 results")).toBeInTheDocument();
  });

  it("category counts match withCounts (All 11 / Drop 002 3 / Core 5 / Accessories 3)", async () => {
    await renderShop();
    // Sanity-pin the fixture-derived expectations to the spec's stated numbers.
    expect(countFor("all")).toBe(11);
    expect(countFor("drop002")).toBe(3);
    expect(countFor("core")).toBe(5);
    expect(countFor("access")).toBe(3);

    const rail = inlineRail();
    // Each category row shows label + its count. Scope to the rail's checkbox row.
    const dropRow = within(rail).getByLabelText("Drop 002").closest("label")!;
    const coreRow = within(rail).getByLabelText("Core").closest("label")!;
    const accessRow = within(rail).getByLabelText("Accessories").closest("label")!;
    expect(dropRow.textContent).toContain(String(countFor("drop002")));
    expect(coreRow.textContent).toContain(String(countFor("core")));
    expect(accessRow.textContent).toContain(String(countFor("access")));
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC2 — category / in-stock / max-price / sort all narrow + reorder the grid.
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC2a — category filter narrows the grid", () => {
  it("selecting 'Drop 002' shows exactly the drop002 products", async () => {
    await renderShop();
    toggleCategory("Drop 002");
    const expected = SM_CATALOGUE.filter((p) => categoryOf(p) === "drop002");
    await waitFor(() => expect(visibleCards().length).toBe(expected.length));
    expect(visibleCards().length).toBe(countFor("drop002")); // 3
    for (const p of expected) {
      expect(screen.getAllByText(p.name).length).toBeGreaterThan(0);
    }
    expect(screen.getByText(`${expected.length} results`)).toBeInTheDocument();
  });

  it("selecting 'Core' shows exactly the 5 core products", async () => {
    await renderShop();
    toggleCategory("Core");
    const expected = SM_CATALOGUE.filter((p) => categoryOf(p) === "core");
    await waitFor(() => expect(visibleCards().length).toBe(expected.length));
    expect(visibleCards().length).toBe(countFor("core")); // 5
  });

  it("selecting 'Accessories' shows exactly the 3 accessories", async () => {
    await renderShop();
    toggleCategory("Accessories");
    const expected = SM_CATALOGUE.filter((p) => categoryOf(p) === "access");
    await waitFor(() => expect(visibleCards().length).toBe(expected.length));
    expect(visibleCards().length).toBe(countFor("access")); // 3
  });

  it("multi-category is a union (Core + Accessories = 8)", async () => {
    await renderShop();
    toggleCategory("Core");
    toggleCategory("Accessories");
    const expected = countFor("core") + countFor("access");
    await waitFor(() => expect(visibleCards().length).toBe(expected));
  });
});

describe("AC2b — availability (in-stock) filter excludes sold-out", () => {
  it("In stock hides the sold-out product (p4 Cell Division Jacket)", async () => {
    await renderShop();
    // Cell Division Jacket (p4) is soldOut in the fixture.
    expect(SM_CATALOGUE.find((p) => p.id === "p4")?.soldOut).toBe(true);
    expect(screen.getAllByText("Cell Division Jacket").length).toBeGreaterThan(0);

    toggleAvailability("In stock");
    const expected = SM_CATALOGUE.filter((p) => !p.soldOut);
    await waitFor(() => expect(visibleCards().length).toBe(expected.length)); // 10
    expect(screen.queryByText("Cell Division Jacket")).not.toBeInTheDocument();
  });

  it("Sold out shows only the sold-out product(s)", async () => {
    await renderShop();
    toggleAvailability("Sold out");
    const expected = SM_CATALOGUE.filter((p) => p.soldOut);
    await waitFor(() => expect(visibleCards().length).toBe(expected.length)); // 1
    expect(screen.getAllByText("Cell Division Jacket").length).toBeGreaterThan(0);
  });
});

describe("AC2c — max-price slider narrows the grid", () => {
  it("dragging max price to 1000 keeps only products ≤ R1000", async () => {
    await renderShop();
    const slider = screen.getAllByLabelText("Maximum price")[0] as HTMLInputElement;
    fireEvent.change(slider, { target: { value: "1000" } });
    const expected = SM_CATALOGUE.filter((p) => p.price <= 1000);
    await waitFor(() => expect(visibleCards().length).toBe(expected.length));
    // The most expensive piece (Cell Division Jacket, R2950) must be gone.
    expect(screen.queryByText("Cell Division Jacket")).not.toBeInTheDocument();
    // The slider reflects the chosen max + the "Up to R…" readout updates.
    // Use the same locale formatting the component uses (en-ZA grouping char
    // may be a non-ASCII separator) so the assertion can't drift.
    expect(slider.value).toBe("1000");
    const readout = `Up to R${(1000).toLocaleString("en-ZA")}`;
    const upTo = Array.from(document.querySelectorAll("div")).some(
      (d) => d.textContent === readout,
    );
    expect(upTo).toBe(true);
  });

  it("max price 450 keeps only the cheapest piece(s)", async () => {
    await renderShop();
    const slider = screen.getAllByLabelText("Maximum price")[0] as HTMLInputElement;
    fireEvent.change(slider, { target: { value: "450" } });
    const expected = SM_CATALOGUE.filter((p) => p.price <= 450);
    await waitFor(() => expect(visibleCards().length).toBe(expected.length));
  });
});

describe("AC2d — sort reorders the grid", () => {
  // Read the on-screen card order by matching the rendered links to product names.
  function orderedNames(): string[] {
    return visibleCards()
      .map((el) => productNames.find((n) => (el.textContent || "").includes(n)))
      .filter(Boolean) as string[];
  }

  it("Featured = seed order (SM_CATALOGUE order)", async () => {
    await renderShop();
    expect(orderedNames()).toEqual(SM_CATALOGUE.map((p) => p.name));
  });

  it("Price low→high sorts ascending by price", async () => {
    await renderShop();
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "low" } });
    const expected = [...SM_CATALOGUE]
      .sort((a, b) => a.price - b.price)
      .map((p) => p.name);
    await waitFor(() => expect(orderedNames()).toEqual(expected));
  });

  it("Price high→low sorts descending by price", async () => {
    await renderShop();
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "high" } });
    const expected = [...SM_CATALOGUE]
      .sort((a, b) => b.price - a.price)
      .map((p) => p.name);
    await waitFor(() => expect(orderedNames()).toEqual(expected));
  });

  it("Name A→Z sorts by localeCompare", async () => {
    await renderShop();
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "name" } });
    const expected = [...SM_CATALOGUE]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => p.name);
    await waitFor(() => expect(orderedNames()).toEqual(expected));
  });
});

describe("AC2e — empty state + Clear filters", () => {
  it("an impossible filter shows 'Nothing matches' and a Clear filters button", async () => {
    await renderShop();
    // Sold-out AND in-stock together => no product qualifies.
    toggleAvailability("In stock");
    toggleAvailability("Sold out");
    await waitFor(() => expect(visibleCards().length).toBe(0));
    expect(screen.getByText("Nothing matches")).toBeInTheDocument();
    const clearBtn = screen.getByRole("button", { name: /Clear filters/i });
    expect(clearBtn).toBeInTheDocument();
  });

  it("'Clear filters' from the empty state restores all 11 cards", async () => {
    await renderShop();
    const slider = screen.getAllByLabelText("Maximum price")[0] as HTMLInputElement;
    fireEvent.change(slider, { target: { value: "450" } });
    toggleCategory("Drop 002"); // drop002 cheapest is 990 > 450 → none match
    await waitFor(() => expect(visibleCards().length).toBe(0));

    fireEvent.click(screen.getByRole("button", { name: /Clear filters/i }));
    await waitFor(() => expect(visibleCards().length).toBe(11));
  });

  it("the rail 'Clear' control appears once filters are active and resets them", async () => {
    await renderShop();
    toggleCategory("Core");
    await waitFor(() =>
      expect(visibleCards().length).toBe(countFor("core")),
    );
    // Active-count "Clear" button in the rail.
    const clear = screen.getAllByRole("button", { name: /^Clear$/i })[0];
    fireEvent.click(clear);
    await waitFor(() => expect(visibleCards().length).toBe(11));
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC3 — ProductCard states: sold-out Tag, low-stock pill, sale strikethrough,
 *        ZAR price, hover-swap.
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC3 — ProductCard states", () => {
  it("sold-out product shows a 'Sold out' Tag", async () => {
    await renderShop();
    expect(screen.getAllByText("Sold out").length).toBeGreaterThan(0);
  });

  it("low-stock product shows an 'Only N left' pill", async () => {
    await renderShop();
    // p1 Shadow Cell Hoodie lowStock:4, p6 Grid Beanie lowStock:2, p9 Short lowStock:3
    expect(screen.getByText("Only 4 left")).toBeInTheDocument();
    expect(screen.getByText("Only 2 left")).toBeInTheDocument();
    expect(screen.getByText("Only 3 left")).toBeInTheDocument();
  });

  it("sale product strikes through compareAt and shows both prices (ZAR)", async () => {
    await renderShop();
    // p3 Meridian Tee — Bone: price 690, compareAt 890.
    expect(screen.getByText("R690")).toBeInTheDocument();
    const struck = screen.getByText("R890");
    expect(struck).toBeInTheDocument();
    expect(struck).toHaveStyle({ textDecoration: "line-through" });
  });

  it("prices render as ZAR (R + en-ZA grouping)", async () => {
    await renderShop();
    // p1 1850 → R1,850 ; p4 2950 → R2,950
    expect(screen.getByText("R1,850")).toBeInTheDocument();
    expect(screen.getByText("R2,950")).toBeInTheDocument();
  });

  it("hover swaps to the product's hoverImage", async () => {
    await renderShop();
    const hoodie = SM_CATALOGUE.find((p) => p.id === "p1")!;
    const card = screen
      .getAllByText(hoodie.name)[0]
      .closest("a") as HTMLAnchorElement;
    const img = within(card).getByRole("img") as HTMLImageElement;
    expect(img.src).toBe(hoodie.image);
    fireEvent.mouseEnter(card);
    expect(img.src).toBe(hoodie.hoverImage);
    fireEvent.mouseLeave(card);
    expect(img.src).toBe(hoodie.image);
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC4 — Filter rail collapses to a drawer/sheet on mobile; responsive layout.
 *        Asserted via the Filter button → dialog behaviour + the CSS module
 *        breakpoints (360 2-up or 1-col list / 460 2-up / 720 sticky rail + 3-up).
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC4 — mobile drawer + responsive contract", () => {
  it("a Filter button opens a dialog containing the rail; close dismisses it", async () => {
    await renderShop();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    const filterBtn = screen.getByRole("button", { name: /^Filter/i });
    fireEvent.click(filterBtn);
    const dialog = screen.getByRole("dialog", { name: /Filters/i });
    expect(dialog).toBeInTheDocument();
    // The rail content is inside the drawer (category checkboxes present).
    expect(within(dialog).getByLabelText("Drop 002")).toBeInTheDocument();
    // "Show N results" CTA in the drawer footer.
    expect(within(dialog).getByText(/Show 11 results/)).toBeInTheDocument();
    // Closing via the scrim dismisses the dialog.
    fireEvent.click(screen.getByRole("button", { name: /Close filters/i }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("CSS module declares the 360/460/720 responsive contract (1→2→3-up + drawer)", () => {
    const css = fs.readFileSync(
      path.join(process.cwd(), "app/shop/Collection.module.css"),
      "utf8",
    );
    // Mobile-first base: 2-up grid, single-column list view.
    expect(css).toMatch(/grid-template-columns:\s*1fr/);
    // 460 → 2-up.
    expect(css).toMatch(/@media\s*\(min-width:\s*460px\)/);
    expect(css).toMatch(/repeat\(2,\s*1fr\)/);
    // 720 → sticky rail beside 3-up grid; mobile filter button retired.
    expect(css).toMatch(/@media\s*\(min-width:\s*720px\)/);
    expect(css).toMatch(/repeat\(3,\s*1fr\)/);
    expect(css).toMatch(/position:\s*sticky/);
    // Drawer / sheet primitives exist for the mobile filter surface.
    expect(css).toMatch(/\.drawer\b/);
    expect(css).toMatch(/\.scrim\b/);
  });

  it("the inline rail is hidden by default and revealed at the 720px breakpoint", () => {
    const css = fs.readFileSync(
      path.join(process.cwd(), "app/shop/Collection.module.css"),
      "utf8",
    );
    // .railInline starts display:none (mobile), becomes display:block at ≥720.
    expect(css).toMatch(/\.railInline\s*\{[^}]*display:\s*none/);
    const desktop = css.slice(css.indexOf("min-width: 720px"));
    expect(desktop).toMatch(/\.railInline\s*\{[^}]*display:\s*block/);
    expect(desktop).toMatch(/\.filterToggle\s*\{[^}]*display:\s*none/);
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * Shop browsing (Dec 2026): departments, type chips, search, Newest sort,
 * grid / list switch, and filters kept in the URL.
 * ──────────────────────────────────────────────────────────────────────── */
describe("Shop — departments, type chips and search", () => {
  it("shows department links for All, Clothing, Footwear and Accessories", async () => {
    await renderShop();
    const nav = screen.getByRole("navigation", { name: /Shop departments/i });
    const names = within(nav)
      .getAllByRole("link")
      .map((a) => (a.textContent || "").replace(/\d+$/, ""));
    expect(names).toEqual(["All", "Clothing", "Footwear", "Accessories"]);
    const all = within(nav).getByRole("link", { name: /^All/ });
    expect(all).toHaveAttribute("aria-current", "page");
  });

  it("the Footwear link shows only footwear, retitles the page and sets ?category=", async () => {
    await renderShop();
    const nav = screen.getByRole("navigation", { name: /Shop departments/i });
    const link = within(nav).getByRole("link", { name: /^Footwear/ });
    expect(link).toHaveAttribute("href", "/shop?category=footwear");
    fireEvent.click(link);
    const expected = SM_CATALOGUE.filter((p) => deptOfType(p.type) === "footwear");
    expect(expected.length).toBeGreaterThan(0);
    await waitFor(() => expect(visibleCards().length).toBe(expected.length));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Footwear");
    expect(window.location.search).toBe("?category=footwear");
    expect(link).toHaveAttribute("aria-current", "page");
  });

  it("type chips narrow Clothing to one type (T-Shirts)", async () => {
    await renderShop();
    const nav = screen.getByRole("navigation", { name: /Shop departments/i });
    fireEvent.click(within(nav).getByRole("link", { name: /^Clothing/ }));
    const chips = await screen.findByRole("group", { name: /Product type/i });
    fireEvent.click(within(chips).getByRole("button", { name: /T-Shirts/ }));
    const expected = SM_CATALOGUE.filter((p) => p.type === "tees");
    await waitFor(() => expect(visibleCards().length).toBe(expected.length));
    expect(within(chips).getByRole("button", { name: /T-Shirts/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(window.location.search).toContain("type=tees");
  });

  it("search narrows by name and by type words, and can be cleared", async () => {
    await renderShop();
    const box = screen.getByRole("searchbox", { name: /Search products/i });
    fireEvent.change(box, { target: { value: "hoodie" } });
    const hoodies = SM_CATALOGUE.filter((p) =>
      `${p.name} ${p.type === "hoodies" ? "hoodies & knits" : ""}`.toLowerCase().includes("hoodie"),
    );
    await waitFor(() => expect(visibleCards().length).toBe(hoodies.length));
    expect(window.location.search).toBe("?q=hoodie");

    fireEvent.change(box, { target: { value: "sneaker" } });
    await waitFor(() => expect(visibleCards().length).toBe(1));
    expect(screen.getAllByText("Court Low Sneaker").length).toBeGreaterThan(0);

    fireEvent.click(screen.getByRole("button", { name: /Clear search/i }));
    await waitFor(() => expect(visibleCards().length).toBe(SM_CATALOGUE.length));
  });

  it("a search with no match shows the empty state, and Clear filters resets the search", async () => {
    await renderShop();
    fireEvent.change(screen.getByRole("searchbox", { name: /Search products/i }), {
      target: { value: "zzz-no-such-thing" },
    });
    await waitFor(() => expect(visibleCards().length).toBe(0));
    expect(screen.getByText("Nothing matches")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Clear filters/i }));
    await waitFor(() => expect(visibleCards().length).toBe(SM_CATALOGUE.length));
    expect(screen.getByRole("searchbox", { name: /Search products/i })).toHaveValue("");
  });

  it("the result count is announced politely to screen readers", async () => {
    await renderShop();
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent(`${SM_CATALOGUE.length} results`);
  });
});

describe("Shop — sort Newest, sizes and grid / list", () => {
  it("Sort offers Newest, which puts the latest products first", async () => {
    await renderShop();
    const sort = screen.getByLabelText("Sort") as HTMLSelectElement;
    expect(Array.from(sort.options).map((o) => o.value)).toEqual([
      "featured",
      "newest",
      "low",
      "high",
      "name",
    ]);
    fireEvent.change(sort, { target: { value: "newest" } });
    const names = () =>
      visibleCards().map((el) => productNames.find((n) => (el.textContent || "").includes(n)));
    const expected = [...SM_CATALOGUE]
      .sort((a, b) => Date.parse(b.createdAt!) - Date.parse(a.createdAt!))
      .map((p) => p.name);
    await waitFor(() => expect(names()).toEqual(expected));
    expect(window.location.search).toBe("?sort=newest");
  });

  it("a size filter keeps only products with that size in stock", async () => {
    await renderShop();
    const sizeBtn = screen.getAllByRole("button", { name: "Size UK 8" })[0];
    fireEvent.click(sizeBtn);
    await waitFor(() => expect(visibleCards().length).toBe(1));
    expect(screen.getAllByText("Court Low Sneaker").length).toBeGreaterThan(0);
    expect(sizeBtn).toHaveAttribute("aria-pressed", "true");
    expect(window.location.search).toBe("?size=UK+8");
  });

  it("switches between grid and list layouts and remembers it in the URL", async () => {
    const { container } = await renderShop();
    const layout = screen.getByRole("group", { name: /Layout/i });
    const grid = within(layout).getByRole("button", { name: "Grid view" });
    const listBtn = within(layout).getByRole("button", { name: "List view" });
    expect(grid).toHaveAttribute("aria-pressed", "true");
    expect(listBtn).toHaveAttribute("aria-pressed", "false");

    fireEvent.click(listBtn);
    await waitFor(() => expect(listBtn).toHaveAttribute("aria-pressed", "true"));
    expect(window.location.search).toBe("?view=list");
    // Same products either way; every card still has exactly one photo.
    expect(visibleCards().length).toBe(SM_CATALOGUE.length);
    for (const card of visibleCards()) expect(within(card).getAllByRole("img")).toHaveLength(1);
    // The list layout lays each card out as a row.
    expect((visibleCards()[0] as HTMLElement).style.flexDirection).toBe("row");

    fireEvent.click(grid);
    await waitFor(() => expect(grid).toHaveAttribute("aria-pressed", "true"));
    expect(window.location.search).toBe("");
    expect((visibleCards()[0] as HTMLElement).style.flexDirection).toBe("column");
    expect(container).toBeTruthy();
  });
});

describe("Shop — filters live in the URL", () => {
  it("opens with the filters a link carries", async () => {
    window.history.replaceState(null, "", "/shop?category=accessories&sort=high&view=list");
    await renderShop();
    const expected = SM_CATALOGUE.filter((p) => deptOfType(p.type) === "accessories")
      .sort((a, b) => b.price - a.price)
      .map((p) => p.name);
    await waitFor(() =>
      expect(
        visibleCards().map((el) => productNames.find((n) => (el.textContent || "").includes(n))),
      ).toEqual(expected),
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Accessories");
    expect((screen.getByLabelText("Sort") as HTMLSelectElement).value).toBe("high");
    expect(screen.getByRole("button", { name: "List view" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("the back button returns to the earlier filters", async () => {
    window.history.replaceState(null, "", "/shop");
    await renderShop();
    toggleCategory("Core");
    const core = SM_CATALOGUE.filter((p) => categoryOf(p) === "core").length;
    await waitFor(() => expect(visibleCards().length).toBe(core));
    expect(window.location.search).toBe("?collection=core");

    // Simulate Back: the browser restores the old URL and fires popstate.
    window.history.replaceState(null, "", "/shop");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await waitFor(() => expect(visibleCards().length).toBe(SM_CATALOGUE.length));
  });

  it("Escape closes the mobile filter drawer", async () => {
    await renderShop();
    fireEvent.click(screen.getByRole("button", { name: /^Filter/i }));
    expect(screen.getByRole("dialog", { name: /Filters/i })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});
