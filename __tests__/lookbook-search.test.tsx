/**
 * Spec 0021 — Lookbook & search (routes `/lookbook` + `/search` overlay),
 * Frontend, jsdom layer.
 *
 * Acceptance criteria (specs/0021-lookbook-search.md):
 *  AC1: Lookbook renders the opener + masonry with "Shop this look" links into PDP/PLP.
 *  AC2: Search overlay opens from the header, matches name + collection
 *       (case-insensitive), shows results with price.
 *  AC3: Verbatim copy; responsive 360/460/720px.
 *
 * Test / verify plan:
 *  - Component test: lookbook tiles render; search returns expected matches + empty state.
 *  - Manual: overlay from header + lookbook at each breakpoint.
 *
 * Tests render the real async server LookbookPage (await LookbookPage()) and the
 * client SearchOverlay (driven directly + via the async SearchPage which fetches
 * the SM_API pool). Everything binds to the SM_API / SM_LOOKS seam — copy is
 * asserted against SM_LOOKS / the prototype, never re-hard-coded blindly.
 *
 * HEADER WIRING NOTE (AC2 "opens from the header"): spec 0021's Contract scopes
 * the trigger to the global header, but its own implementation note + CLAUDE.md
 * freeze the shared app shell for this spec. The dev mounted the overlay as a
 * dedicated /search route (open-by-default, Escape/backdrop route back). Pointing
 * the header icon at /search is explicitly deferred to integration 0023. We
 * therefore test the overlay's behaviour at /search and FLAG header wiring as a
 * 0023 item (not a 0021 failure) — see the "header trigger" describe block.
 *
 * next/navigation is mocked: SearchOverlay calls router.back() (close) +
 * router.push() (open product); ShopLooksCta calls router.push(). Test files
 * only — never edits implementation or designs/.
 */
import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import {
  render,
  screen,
  cleanup,
  fireEvent,
  within,
} from "@testing-library/react";

// next/navigation — capture router.push / router.back across the suite.
const push = vi.fn();
const back = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, back }),
}));

import LookbookPage from "@/app/lookbook/page";
import { LookTile } from "@/app/lookbook/LookTile";
import { ShopLooksCta } from "@/app/lookbook/ShopLooksCta";
import SearchPage from "@/app/search/page";
import { SearchOverlay } from "@/app/search/SearchOverlay";
import {
  SM_API,
  SM_LOOKS,
  SM_CATALOGUE,
  type SMLook,
  type SMProduct,
} from "@/lib/sm-api";
import { formatZAR } from "@/lib/money";

afterEach(() => {
  cleanup();
  push.mockReset();
  back.mockReset();
});

/* ── Helpers ──────────────────────────────────────────────────────────────── */

async function renderLookbook() {
  const el = await LookbookPage();
  return render(el);
}

async function renderSearch() {
  const el = await SearchPage();
  return render(el);
}

function styleText(container: HTMLElement) {
  return Array.from(container.querySelectorAll("style"))
    .map((s) => s.textContent || "")
    .join("\n");
}

const lookById = (id: string): SMLook => SM_LOOKS.find((l) => l.id === id)!;

/* ────────────────────────────────────────────────────────────────────────
 * Verify plan / fixture sanity — the seam must return the prototype's looks
 * and the searchable product pool, so drift surfaces as one clear failure.
 * ──────────────────────────────────────────────────────────────────────── */
describe("Fixtures (SM_LOOKS + SM_API.getProducts seam)", () => {
  it("SM_LOOKS is the 6 prototype looks with tall/wide/reg spans", () => {
    expect(SM_LOOKS).toHaveLength(6);
    expect(SM_LOOKS.map((l) => l.span)).toEqual([
      "tall",
      "wide",
      "reg",
      "reg",
      "tall",
      "wide",
    ]);
    // Every span value is one of the three legal spans.
    for (const l of SM_LOOKS) {
      expect(["tall", "wide", "reg"]).toContain(l.span);
    }
  });

  it("SM_API.getProducts() returns the full 11-item catalogue to search (from the DB)", async () => {
    // Spec 0023: SM_API now reads the seeded DB (richer 12-key rows), NOT the
    // static SM_CATALOGUE mock. Assert the ids/length + the fields search uses
    // (name, collection, price) match the catalogue, rather than deep-equal.
    const pool = await SM_API.getProducts();
    expect(pool).toHaveLength(11);
    expect(pool.map((p) => p.id).sort()).toEqual(SM_CATALOGUE.map((p) => p.id).sort());
    for (const expected of SM_CATALOGUE) {
      const got = pool.find((p) => p.id === expected.id)!;
      expect(got).toBeTruthy();
      expect(got.name).toBe(expected.name);
      expect(got.collection).toBe(expected.collection);
      expect(got.price).toBe(expected.price);
    }
  });
});

/* ════════════════════════════════════════════════════════════════════════
 * AC1 — Lookbook renders the opener + masonry with "Shop this look" links.
 * Verify plan: lookbook tiles render.
 * ════════════════════════════════════════════════════════════════════════ */
describe("AC1 — lookbook full-bleed opener", () => {
  it("renders the 'Shadow Cell' opener heading (h1)", async () => {
    await renderLookbook();
    expect(
      screen.getByRole("heading", { level: 1, name: "Shadow Cell" }),
    ).toBeInTheDocument();
  });

  it("renders the opener kicker + blurb verbatim", async () => {
    await renderLookbook();
    expect(screen.getByText("Lookbook — Chapter 02")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Shot over one morning in Maboneng, Johannesburg. Twelve looks, 120 pieces, one colour.",
      ),
    ).toBeInTheDocument();
  });

  it("opener carries a full-bleed background image", async () => {
    const { container } = await renderLookbook();
    const opener = container.querySelector(".sm-lb-opener") as HTMLElement;
    expect(opener).toBeTruthy();
    const img = opener.querySelector("img") as HTMLImageElement;
    expect(img).toBeTruthy();
    expect(img.getAttribute("src")).toContain("photo-1483985988355");
  });
});

describe("AC1 — editorial masonry renders every look from SM_LOOKS", () => {
  it("renders one tile per look (6 tiles), each titled from SM_LOOKS", async () => {
    const { container } = await renderLookbook();
    const grid = container.querySelector(".sm-lb-grid") as HTMLElement;
    expect(grid).toBeTruthy();
    // 6 look tiles = 6 links in the grid.
    const tiles = grid.querySelectorAll("a");
    expect(tiles).toHaveLength(SM_LOOKS.length);
    for (const look of SM_LOOKS) {
      expect(within(grid).getByText(look.title)).toBeInTheDocument();
    }
  });

  it("each tile renders its number watermark + credit verbatim", async () => {
    const { container } = await renderLookbook();
    const grid = container.querySelector(".sm-lb-grid") as HTMLElement;
    for (const look of SM_LOOKS) {
      expect(within(grid).getByText(look.n)).toBeInTheDocument();
      expect(within(grid).getByText(look.credit)).toBeInTheDocument();
    }
  });

  it("each tile carries its span (tall/wide/reg) via data-span so the masonry honours it", async () => {
    const { container } = await renderLookbook();
    const grid = container.querySelector(".sm-lb-grid") as HTMLElement;
    const tiles = Array.from(grid.querySelectorAll("a"));
    const spans = tiles.map((t) => t.getAttribute("data-span"));
    expect(spans).toEqual(SM_LOOKS.map((l) => l.span));
    // The CSS maps tall→row-span-2 and wide→col-span-2 (the editorial masonry).
    const css = styleText(container).replace(/\s+/g, " ");
    expect(css).toMatch(/\[data-span="tall"\] \{ grid-row: span 2/);
    expect(css).toMatch(/\[data-span="wide"\] \{ grid-column: span 2/);
  });
});

describe("AC1 — 'Shop this look' links into the shop (PLP)", () => {
  it("every masonry tile is a link to /shop (the prototype's onShop)", async () => {
    const { container } = await renderLookbook();
    const grid = container.querySelector(".sm-lb-grid") as HTMLElement;
    const tiles = Array.from(grid.querySelectorAll("a"));
    expect(tiles).toHaveLength(6);
    for (const t of tiles) {
      expect(t).toHaveAttribute("href", "/shop");
    }
  });

  it("a single LookTile exposes the 'Shop this look' affordance and links to its href", () => {
    const look = lookById("l1");
    render(<LookTile look={look} href="/shop" />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/shop");
    // The hover credit bar exposes the "Shop" affordance (the prototype's
    // "Shop this look" CTA) + an accessible label naming the look.
    expect(within(link).getByText("Shop")).toBeInTheDocument();
    expect(link).toHaveAttribute("aria-label", "Shop the look — First Light");
  });

  it("LookTile hover zooms the image then restores (the prototype's scale toggle)", () => {
    render(<LookTile look={lookById("l2")} href="/shop" />);
    const link = screen.getByRole("link");
    const img = link.querySelector("img") as HTMLImageElement;
    expect(img).toHaveStyle({ transform: "scale(1)" });
    fireEvent.mouseEnter(link);
    expect(img).toHaveStyle({ transform: "scale(1.05)" });
    fireEvent.mouseLeave(link);
    expect(img).toHaveStyle({ transform: "scale(1)" });
  });
});

describe("AC1 — credits block + 'Shop the looks' CTA", () => {
  it("renders the verbatim credits line", async () => {
    await renderLookbook();
    expect(screen.getByText("Credits")).toBeInTheDocument();
    expect(
      screen.getByText(
        /Photography — K\. Mokoena · Styling — Studio · Location — Maboneng Precinct, JHB ·/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Models — Themba, Naledi, Sipho · Production — Sir Miyaki/),
    ).toBeInTheDocument();
  });

  it("'Shop the looks' CTA routes to /shop", async () => {
    await renderLookbook();
    const cta = screen.getByRole("button", { name: /shop the looks/i });
    fireEvent.click(cta);
    expect(push).toHaveBeenCalledWith("/shop");
  });

  it("ShopLooksCta in isolation pushes its href", () => {
    render(<ShopLooksCta href="/shop" />);
    fireEvent.click(screen.getByRole("button", { name: /shop the looks/i }));
    expect(push).toHaveBeenCalledWith("/shop");
  });
});

/* ════════════════════════════════════════════════════════════════════════
 * AC2 — Search overlay matches name + collection (case-insensitive), shows
 * results with price + links to PDP. Verify plan: search returns expected
 * matches + empty state.
 * ════════════════════════════════════════════════════════════════════════ */

async function getPool(): Promise<SMProduct[]> {
  return SM_API.getProducts();
}

describe("AC2 — search filters products by NAME (case-insensitive)", () => {
  it("typing a product name substring returns matching products", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    fireEvent.change(screen.getByLabelText("Search the collection"), {
      target: { value: "hoodie" },
    });
    // "Shadow Cell Hoodie" matches by name.
    expect(screen.getByText("Shadow Cell Hoodie")).toBeInTheDocument();
  });

  it("matching is case-INSENSITIVE on the name (UPPER query still matches)", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    fireEvent.change(screen.getByLabelText("Search the collection"), {
      target: { value: "RONIN" },
    });
    // Ronin Cargo Pant + Ronin Shell Jacket match by name regardless of case.
    expect(screen.getByText("Ronin Cargo Pant")).toBeInTheDocument();
    expect(screen.getByText("Ronin Shell Jacket")).toBeInTheDocument();
    // Result count reflects exactly the 2 name matches.
    expect(screen.getByText("2 results")).toBeInTheDocument();
  });
});

describe("AC2 — search ALSO filters by COLLECTION (case-insensitive)", () => {
  it("typing a collection name returns every product in that collection", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    fireEvent.change(screen.getByLabelText("Search the collection"), {
      target: { value: "accessories" },
    });
    // Grid Beanie (p6) + Cell Cap (p8) are the Accessories collection.
    expect(screen.getByText("Grid Beanie")).toBeInTheDocument();
    expect(screen.getByText("Cell Cap — Bone")).toBeInTheDocument();
    // A non-accessory must NOT appear.
    expect(screen.queryByText("Ronin Cargo Pant")).toBeNull();
  });

  it("collection match is case-insensitive ('shadow cell' lower-cased)", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    fireEvent.change(screen.getByLabelText("Search the collection"), {
      target: { value: "shadow cell" },
    });
    // "Drop 002 · Shadow Cell" collection → p1, p4, p9. Plus name match on
    // "Shadow Cell Hoodie"/"Shadow Cell Short" (same set).
    const expected = SM_CATALOGUE.filter(
      (p) =>
        p.name.toLowerCase().includes("shadow cell") ||
        p.collection.toLowerCase().includes("shadow cell"),
    );
    expect(expected.length).toBeGreaterThanOrEqual(3);
    for (const p of expected) {
      expect(screen.getByText(p.name)).toBeInTheDocument();
    }
  });

  it("name OR collection — 'core' (collection only) returns the Core pieces", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    fireEvent.change(screen.getByLabelText("Search the collection"), {
      target: { value: "Core" },
    });
    const expected = SM_CATALOGUE.filter((p) =>
      p.collection.toLowerCase().includes("core"),
    );
    expect(screen.getByText(`${expected.length} results`)).toBeInTheDocument();
    for (const p of expected) {
      expect(screen.getByText(p.name)).toBeInTheDocument();
    }
  });
});

describe("AC2 — results render with price + link to /product/:id", () => {
  it("each result shows the product price (formatted ZAR) and its collection", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    fireEvent.change(screen.getByLabelText("Search the collection"), {
      target: { value: "hoodie" },
    });
    const hoodie = SM_CATALOGUE.find((p) => p.id === "p1")!;
    const row = screen.getByText(hoodie.name).closest("a") as HTMLAnchorElement;
    // Price atom renders R1,850 (formatZAR is the shared money helper).
    expect(within(row).getByText(formatZAR(hoodie.price))).toBeInTheDocument();
    // Collection sits in the row meta.
    expect(within(row).getByText(hoodie.collection)).toBeInTheDocument();
  });

  it("each result links to /product/:id", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    fireEvent.change(screen.getByLabelText("Search the collection"), {
      target: { value: "ronin" },
    });
    const row = screen.getByText("Ronin Cargo Pant").closest("a") as HTMLAnchorElement;
    expect(row.getAttribute("href")).toBe("/product/p2");
  });

  it("clicking a result routes to its PDP via router.push", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    fireEvent.change(screen.getByLabelText("Search the collection"), {
      target: { value: "beanie" },
    });
    fireEvent.click(screen.getByText("Grid Beanie"));
    expect(push).toHaveBeenCalledWith("/product/p6");
  });
});

describe("AC2 — empty / no-results state", () => {
  it("shows the verbatim 'No matches for ...' empty state for an unmatched query", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    fireEvent.change(screen.getByLabelText("Search the collection"), {
      target: { value: "zzznotaproduct" },
    });
    expect(screen.getByText(/No matches for/)).toBeInTheDocument();
    // The query is echoed back inside the empty-state copy.
    expect(screen.getByText(/zzznotaproduct/)).toBeInTheDocument();
    // No result rows rendered.
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("shows 0 results count for an unmatched query", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    fireEvent.change(screen.getByLabelText("Search the collection"), {
      target: { value: "zzz" },
    });
    expect(screen.getByText("0 results")).toBeInTheDocument();
  });
});

describe("AC2 — suggestion chips while the query is empty", () => {
  it("renders the 'Popular' suggestion chips before any query is typed", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    expect(screen.getByText("Popular")).toBeInTheDocument();
    // The chips are buttons; clicking one populates the query and runs the search.
    expect(screen.getByRole("button", { name: "Shadow Cell" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hoodie" })).toBeInTheDocument();
  });

  it("clicking a suggestion chip runs that search (chip → query → results)", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    fireEvent.click(screen.getByRole("button", { name: "Hoodie" }));
    // Now the chips are gone and the matching product is shown.
    expect(screen.queryByText("Popular")).toBeNull();
    expect(screen.getByText("Shadow Cell Hoodie")).toBeInTheDocument();
  });

  it("no result rows render until a query is entered (empty == chips, not results)", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    // Suggestion chips are buttons, not product links → no /product links yet.
    expect(
      screen.queryAllByText(/result/).length,
    ).toBe(0);
  });
});

describe("AC2 — overlay opens on its route (header wiring = 0023, see note)", () => {
  it("SearchPage (async server) fetches the pool via SM_API and mounts the overlay open", async () => {
    await renderSearch();
    // Overlay is rendered open-by-default (a dialog with the query input).
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText("Search the collection")).toBeInTheDocument();
    // Bound to the seam: searching surfaces a real catalogue product.
    fireEvent.change(screen.getByLabelText("Search the collection"), {
      target: { value: "jacket" },
    });
    expect(screen.getByText("Cell Division Jacket")).toBeInTheDocument();
  });

  /**
   * Header-trigger flag: spec 0021's Contract says "triggered from the header
   * search icon ... mounts at the app shell level". The dev deferred pointing
   * the (shell-owned) header icon at /search to integration 0023, mounting the
   * overlay as an open-by-default /search route instead. This test documents
   * that the OVERLAY half (the part 0021 owns: open behaviour + close routing)
   * works; the actual header icon → /search wiring is verified in 0023.
   */
  it("[0023 boundary] overlay close routing works; header→/search link is a 0023 item", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    // The 0021-owned overlay opens (dialog) and offers a way back.
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /close search/i })).toBeInTheDocument();
  });
});

describe("AC2 — Escape + backdrop close the overlay (route back)", () => {
  it("pressing Escape routes back (closes the overlay)", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("clicking the backdrop (outside the panel) routes back", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    fireEvent.click(screen.getByRole("dialog"));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("clicking the close (×) button routes back", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    fireEvent.click(screen.getByRole("button", { name: /close search/i }));
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("clicking INSIDE the panel (input) does NOT close the overlay", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    fireEvent.click(screen.getByLabelText("Search the collection"));
    expect(back).not.toHaveBeenCalled();
  });
});

/* ════════════════════════════════════════════════════════════════════════
 * AC3 — Verbatim copy + responsive 360 / 460 / 720px.
 * ════════════════════════════════════════════════════════════════════════ */
describe("AC3 — verbatim copy (lookbook + search)", () => {
  it("lookbook opener + credits copy is verbatim (no paraphrase)", async () => {
    await renderLookbook();
    expect(screen.getByText("Lookbook — Chapter 02")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Shadow Cell" })).toBeInTheDocument();
    expect(
      screen.getByText(
        "Shot over one morning in Maboneng, Johannesburg. Twelve looks, 120 pieces, one colour.",
      ),
    ).toBeInTheDocument();
  });

  it("search input placeholder is verbatim", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    expect(
      screen.getByPlaceholderText("Search the collection…"),
    ).toBeInTheDocument();
  });

  it("search 'Popular' kicker is verbatim", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    expect(screen.getByText("Popular")).toBeInTheDocument();
  });
});

describe("AC3 — lookbook responsive (1-col @360 / 2-up masonry @460 / @720)", () => {
  it("base (~360px): masonry is a single column", async () => {
    const { container } = await renderLookbook();
    const css = styleText(container).replace(/\s+/g, " ");
    const base = css.slice(0, css.indexOf("@media"));
    expect(base).toMatch(/\.sm-lb-grid \{[^}]*grid-template-columns: minmax\(0, 1fr\)/);
  });

  it("460px breakpoint: masonry becomes the 2-up editorial grid with spans", async () => {
    const { container } = await renderLookbook();
    const css = styleText(container).replace(/\s+/g, " ");
    expect(css).toMatch(/@media \(min-width: 460px\)/);
    expect(css).toMatch(
      /@media \(min-width: 460px\) \{[^@]*\.sm-lb-grid \{ grid-template-columns: repeat\(2, 1fr\)/,
    );
    // The tall/wide spans only apply in the 2-up grid.
    expect(css).toMatch(/\[data-span="tall"\] \{ grid-row: span 2/);
    expect(css).toMatch(/\[data-span="wide"\] \{ grid-column: span 2/);
  });

  it("720px breakpoint present (desktop spacing layer)", async () => {
    const { container } = await renderLookbook();
    const css = styleText(container).replace(/\s+/g, " ");
    expect(css).toMatch(/@media \(min-width: 720px\)/);
  });
});

describe("AC3 — search overlay responsive (full-width @360, capped panel up)", () => {
  it("overlay is fixed full-screen, the panel is full-width then capped (maxWidth)", async () => {
    const pool = await getPool();
    render(<SearchOverlay pool={pool} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveStyle({ position: "fixed" });
    // The inner panel: full width at base, capped to a readable column above.
    const panel = dialog.querySelector("div") as HTMLElement;
    expect(panel).toHaveStyle({ width: "100%" });
    expect(panel.style.maxWidth).toBe("680px");
  });
});
