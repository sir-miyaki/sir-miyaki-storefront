/**
 * Spec 0013 — Home (route `/`), Frontend, jsdom layer.
 *
 * Acceptance criteria (specs/0013-home.md):
 *  AC1: Hero copy verbatim; "armour" italic + crimson; CTAs "Shop the drop" / "Watch the film".
 *  AC2: Countdown ticks to the drop target; announcement bar text matches.
 *  AC3: Product grid renders cards (hover-swap, tags, low-stock) with category chips.
 *  AC4: Responsive at 360/460/720px.
 *
 * Verify plan:
 *  - Component test: hero renders headline + countdown; grid renders cards from mock data.
 *
 * Tests render the home child components (Hero / Manifesto / ProductGrid) directly,
 * plus the composed async server page, and bind to the SM_API seam (NOT a hard-coded
 * count) — getProducts() returns the 11-item SM_CATALOGUE.
 */
import { describe, it, expect, afterEach, vi } from "vitest";
import { render, screen, cleanup, fireEvent, within } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";

import { Hero } from "@/app/(home)/Hero";
import { Manifesto } from "@/app/(home)/Manifesto";
import { ProductGrid } from "@/app/(home)/ProductGrid";
import HomePage from "@/app/(home)/LegacyHome";
import { SM_API, SM_CATALOGUE, filterProducts } from "@/lib/sm-api";
import type { SMProduct } from "@/components/ui";

afterEach(cleanup);

/* ────────────────────────────────────────────────────────────────────────
 * AC1 — Hero copy verbatim; "armour" italic + crimson; both CTA labels.
 * Verify plan: hero renders headline + countdown.
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC1 — Hero copy verbatim + italic-crimson 'armour' + CTAs", () => {
  const future = Date.now() + 21 * 86_400_000;

  it("renders the verbatim eyebrow 'Chapter 02 — The Shadow Cell'", () => {
    render(<Hero dropTarget={future} dropLabel="Drop 003 — Concrete Bloom" />);
    expect(screen.getByText("Chapter 02 — The Shadow Cell")).toBeInTheDocument();
  });

  it("renders the headline lines 'Precision' / 'worn as' + 'armour' + period", () => {
    const { container } = render(
      <Hero dropTarget={future} dropLabel="Drop 003 — Concrete Bloom" />,
    );
    const h1 = container.querySelector("h1") as HTMLElement;
    expect(h1).not.toBeNull();
    // textContent collapses the <br> and the <span>: "Precisionworn as armour."
    expect(h1.textContent).toContain("Precision");
    expect(h1.textContent).toContain("worn as");
    expect(h1.textContent).toContain("armour");
    expect(h1.textContent?.trim().endsWith("armour.")).toBe(true);
  });

  it("renders 'armour' as a span that is italic + crimson (var(--primary))", () => {
    render(<Hero dropTarget={future} dropLabel="Drop 003 — Concrete Bloom" />);
    const armour = screen.getByText("armour");
    expect(armour.tagName).toBe("SPAN");
    expect(armour).toHaveStyle({ fontStyle: "italic" });
    // The span sets the colour inline; jsdom 31 works out var() in computed
    // styles, and the test page has no --primary, so read the inline style.
    expect(armour.style.color).toBe("var(--primary)");
  });

  it("renders the verbatim body copy", () => {
    render(<Hero dropTarget={future} dropLabel="Drop 003 — Concrete Bloom" />);
    expect(
      screen.getByText(
        /A limited cut of 120 pieces\. Cut, dyed and finished in Johannesburg\. Once it's gone, it stays gone\./,
      ),
    ).toBeInTheDocument();
  });

  it("renders both CTAs: 'Shop the drop' (with arrow) and 'Watch the film'", () => {
    render(<Hero dropTarget={future} dropLabel="Drop 003 — Concrete Bloom" />);
    const shop = screen.getByRole("button", { name: /shop the drop/i });
    const film = screen.getByRole("button", { name: /watch the film/i });
    expect(shop).toBeInTheDocument();
    expect(film).toBeInTheDocument();
    // 'Shop the drop' carries the arrow_forward Material Symbols ligature
    expect(shop.textContent).toContain("arrow_forward");
  });

  it("fires onShop when 'Shop the drop' is clicked", () => {
    const onShop = vi.fn();
    render(<Hero dropTarget={future} onShop={onShop} />);
    fireEvent.click(screen.getByRole("button", { name: /shop the drop/i }));
    expect(onShop).toHaveBeenCalledTimes(1);
  });

  it("is a full-bleed hero of at least 600px min-height", () => {
    const { container } = render(<Hero dropTarget={future} />);
    const section = container.querySelector("section") as HTMLElement;
    expect(section).toHaveStyle({ minHeight: "600px" });
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC2 — Countdown ticks to the drop target; announcement bar text matches.
 * Verify plan: hero renders countdown.
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC2 — DropCountdown is fed the drop target + label", () => {
  it("renders DD:HH:MM:SS units + the drop label when target is in the future", () => {
    const future = Date.now() + 21 * 86_400_000;
    render(<Hero dropTarget={future} dropLabel="Drop 003 — Concrete Bloom" />);
    expect(screen.getByText("Days")).toBeInTheDocument();
    expect(screen.getByText("Hrs")).toBeInTheDocument();
    expect(screen.getByText("Min")).toBeInTheDocument();
    expect(screen.getByText("Sec")).toBeInTheDocument();
    expect(screen.getByText("Drop 003 — Concrete Bloom")).toBeInTheDocument();
  });

  it("flips to 'Live now' / 'Available now' when fed a target of 0 (live drop, no target)", () => {
    // page passes heroDrop.target ?? 0 → live drop d002 carries no target → 0
    render(<Hero dropTarget={0} dropLabel="Drop 002 — Shadow Cell" />);
    expect(screen.getByText(/Live now/i)).toBeInTheDocument();
    expect(screen.getByText(/Available now/i)).toBeInTheDocument();
  });

  it("the announcement bar copy is present verbatim in the shell (layout/AnnouncementBar)", () => {
    // Spec/README §Screens 1: the announcement bar text comes from the app shell
    // (app/layout.tsx), not the page. Assert the verbatim string is wired there.
    const shellSrc = fs.readFileSync(
      path.join(process.cwd(), "components", "shell", "AnnouncementBar.tsx"),
      "utf8",
    );
    expect(shellSrc).toContain(
      "Drop 002 — Shadow Cell · Friday 18:00 SAST · Free shipping over R1500",
    );
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC3 — Product grid renders cards (hover-swap, tags, low-stock) + category chips.
 * Verify plan: grid renders cards from mock data.
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC3 — ProductGrid renders cards from the SM_API seam with category chips", () => {
  it("renders one ProductCard per product from SM_API.getProducts() (the seam, not a hard 6)", async () => {
    const products = await SM_API.getProducts();
    render(<ProductGrid products={products} />);
    // each ProductCard is an <a role=link>
    expect(screen.getAllByRole("link")).toHaveLength(products.length);
    expect(products.length).toBe(SM_CATALOGUE.length); // 11 from the catalogue
  });

  it("loads product card photos only when they come near the screen", async () => {
    const products = await SM_API.getProducts();
    render(<ProductGrid products={products} />);
    const photos = screen.getAllByRole("link").map((a) => a.querySelector("img"));
    expect(photos.length).toBeGreaterThan(0);
    for (const img of photos) {
      expect(img).toHaveAttribute("loading", "lazy");
      expect(img).toHaveAttribute("decoding", "async");
    }
  });

  it("renders the category FilterChips with live counts (withCounts over the catalogue)", async () => {
    const products = await SM_API.getProducts();
    render(<ProductGrid products={products} />);
    expect(screen.getByRole("tab", { name: /All \(11\)/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Drop 002 \(3\)/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Core \(5\)/ })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Accessories \(3\)/ })).toBeInTheDocument();
  });

  it("defaults to 'All' selected and shows the full grid + the 'Index — N pieces' kicker", async () => {
    const products = await SM_API.getProducts();
    render(<ProductGrid products={products} />);
    expect(screen.getByRole("tab", { name: /All/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText(`Index — ${products.length} pieces`)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "The collection" })).toBeInTheDocument();
  });

  it("clicking a category chip narrows the grid (Drop 002 → 3 cards)", async () => {
    const products = await SM_API.getProducts();
    render(<ProductGrid products={products} />);
    fireEvent.click(screen.getByRole("tab", { name: /Drop 002/ }));
    const expected = filterProducts(products, "drop002");
    expect(expected).toHaveLength(3);
    expect(screen.getAllByRole("link")).toHaveLength(3);
    // verbatim Drop 002 product is present, a Core-only product is not
    expect(screen.getByText("Shadow Cell Hoodie")).toBeInTheDocument();
    expect(screen.queryByText("Ronin Cargo Pant")).toBeNull();
  });

  it("filtering by Accessories narrows to 3 and Core to 5", async () => {
    const products = await SM_API.getProducts();
    render(<ProductGrid products={products} />);
    fireEvent.click(screen.getByRole("tab", { name: /Accessories/ }));
    expect(screen.getAllByRole("link")).toHaveLength(3);
    fireEvent.click(screen.getByRole("tab", { name: /Core/ }));
    expect(screen.getAllByRole("link")).toHaveLength(5);
  });

  it("renders a status tag and a low-stock pill on a card (tags / low-stock)", async () => {
    const products = await SM_API.getProducts();
    render(<ProductGrid products={products} />);
    // p1 Shadow Cell Hoodie: tag "New" + lowStock 4 (scope to that card —
    // multiple products carry a "New" tag, so assert within p1's card).
    const card = screen.getByText("Shadow Cell Hoodie").closest("a") as HTMLAnchorElement;
    expect(within(card).getByText("New")).toBeInTheDocument();
    expect(within(card).getByText(/Only 4 left/i)).toBeInTheDocument();
  });

  it("hover-swaps a card image to its hoverImage and back", async () => {
    const products = await SM_API.getProducts();
    render(<ProductGrid products={products} />);
    const p1 = products[0];
    const card = screen.getByText(p1.name).closest("a") as HTMLAnchorElement;
    const img = card.querySelector("img") as HTMLImageElement;
    expect(img.getAttribute("src")).toBe(p1.image);
    fireEvent.mouseEnter(card);
    expect(img.getAttribute("src")).toBe(p1.hoverImage);
    fireEvent.mouseLeave(card);
    expect(img.getAttribute("src")).toBe(p1.image);
  });

  it("shows the empty state when no products match a category", () => {
    const onlyCore: SMProduct[] = SM_CATALOGUE.filter((p) => p.cat === "core");
    render(<ProductGrid products={onlyCore} />);
    fireEvent.click(screen.getByRole("tab", { name: /Drop 002/ }));
    expect(screen.getByText(/No pieces in this category/i)).toBeInTheDocument();
    expect(screen.queryAllByRole("link")).toHaveLength(0);
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * Manifesto — verbatim copy.
 * ──────────────────────────────────────────────────────────────────────── */
describe("Manifesto band renders verbatim copy", () => {
  it("renders the kicker 'Manifesto — №001' and the serif statement", () => {
    render(<Manifesto />);
    expect(screen.getByText("Manifesto — №001")).toBeInTheDocument();
    expect(
      screen.getByText(
        /We make few things, slowly\. Each piece is a discipline — cut to a line, dyed to a shadow, numbered and released once\. The rest is silence\./,
      ),
    ).toBeInTheDocument();
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * AC4 — Responsive at 360/460/720px (asserted via the ProductGrid CSS module).
 * Mobile-first: 1-up phone / 2-up tablet (>=460) / 3-up desktop (>=720).
 * ──────────────────────────────────────────────────────────────────────── */
describe("AC4 — responsive product grid (1-up / 2-up @460 / 3-up @720)", () => {
  const css = fs.readFileSync(
    path.join(process.cwd(), "app", "(home)", "ProductGrid.module.css"),
    "utf8",
  );
  const compact = css.replace(/\s+/g, " ");

  it("base (phone ~360px) is a single column", () => {
    // first .grid rule sets grid-template-columns: 1fr (before any media query)
    const base = css.slice(0, css.indexOf("@media"));
    expect(base).toMatch(/grid-template-columns:\s*1fr/);
  });

  it("tablet breakpoint at 460px goes 2-up", () => {
    expect(compact).toMatch(
      /@media \(min-width: 460px\) \{ \.grid \{ grid-template-columns: repeat\(2, 1fr\)/,
    );
  });

  it("desktop breakpoint at 720px goes 3-up", () => {
    expect(compact).toMatch(
      /@media \(min-width: 720px\) \{ \.grid \{ grid-template-columns: repeat\(3, 1fr\)/,
    );
  });

  it("the grid container uses the responsive CSS module class", async () => {
    const products = await SM_API.getProducts();
    const { container } = render(<ProductGrid products={products} />);
    // CSS modules are not transformed in jsdom; the className references styles.grid
    const grid = container.querySelector("[class*='grid']");
    expect(grid).not.toBeNull();
    expect(grid?.querySelectorAll("a").length).toBe(products.length);
  });
});

/* ────────────────────────────────────────────────────────────────────────
 * Composition — the async server page binds Hero/Manifesto/ProductGrid/Newsletter
 * to the SM_API seam and picks the hero drop (live → upcoming → first).
 * ──────────────────────────────────────────────────────────────────────── */
describe("HomePage composition (async server component)", () => {
  it("composes Hero + Manifesto + ProductGrid + Newsletter bound to the seam", async () => {
    const el = await HomePage();
    render(el);

    // Hero copy
    expect(screen.getByText("Chapter 02 — The Shadow Cell")).toBeInTheDocument();
    expect(screen.getByText("armour")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /shop the drop/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /watch the film/i })).toBeInTheDocument();

    // Manifesto
    expect(screen.getByText("Manifesto — №001")).toBeInTheDocument();

    // ProductGrid bound to SM_API.getProducts() → 9 cards
    const products = await SM_API.getProducts();
    expect(screen.getAllByRole("link")).toHaveLength(products.length);
    expect(screen.getByText(`Index — ${products.length} pieces`)).toBeInTheDocument();
  });

  it("picks the live drop (d002) → countdown shows 'Live now' (live carries no target)", async () => {
    const el = await HomePage();
    render(el);
    // pickHeroDrop: live d002 has no target → dropTarget 0 → Live now / Available now
    expect(screen.getByText(/Live now/i)).toBeInTheDocument();
    expect(screen.getByText(/Available now/i)).toBeInTheDocument();
  });

  it("does NOT re-render the shell AnnouncementBar/Header/Footer inside the page", async () => {
    const el = await HomePage();
    const { container } = render(el);
    // page output has no <header> or <footer> — those live in app/layout.tsx
    expect(container.querySelector("header")).toBeNull();
    expect(container.querySelector("footer")).toBeNull();
  });
});
