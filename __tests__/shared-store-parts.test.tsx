// Build plan step 1, shared store parts: the Aisles / Categories wording rule,
// the aisle or category bar, the small product grid and the compact product
// card (grid spec and designs GA-*, CT-list-categories, approved 20 Dec).
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { cleanup, render, screen, within } from "@testing-library/react";

const nav = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => nav.pathname,
}));

import { AISLE_KINDS, groupWords } from "@/lib/shop/wording";
import { CategoryBar, isSitePath, pagePath } from "@/components/storefront/CategoryBar";
import { ProductGrid } from "@/components/storefront/ProductGrid";
import { ProductCard } from "@/components/ui/ProductCard";
import { StoreShell } from "@/components/storefront/StoreShell";
import { StoreCartProvider } from "@/components/storefront/StoreCartProvider";
import { ICON_NAMES } from "@/app/fonts";
import type { SMProduct } from "@/components/ui/types";
import { readFileSync } from "node:fs";
import path from "node:path";

afterEach(() => {
  cleanup();
  nav.pathname = "/";
});

describe("groupWords", () => {
  it("says Aisles in a Grocery store", () => {
    expect(groupWords("Grocery")).toEqual({
      plural: "Aisles",
      one: "aisle",
      all: "All aisles",
      shopBy: "Shop by aisle",
      kicker: "Aisle",
      sub: "sub-aisle",
    });
    expect(groupWords("  Grocery ")).toMatchObject({ plural: "Aisles" });
  });

  it("says Categories in every other store, and when the kind is missing", () => {
    for (const kind of ["Streetwear", "Clothing", "Beauty", "Food", "Food and drink", "Home and decor", "Other", "grocery", "", null, undefined]) {
      expect(groupWords(kind)).toEqual({
        plural: "Categories",
        one: "category",
        all: "All categories",
        shopBy: "Shop by category",
        kicker: "Category",
        sub: "sub-category",
      });
    }
  });

  it("has only Grocery saying Aisles", () => {
    expect(AISLE_KINDS).toEqual(["Grocery"]);
  });
});

const AISLES = [
  { label: "Fruit & veg", href: "/g/aisles/fruit-veg" },
  { label: "Dairy & eggs", href: "/g/aisles/dairy-eggs" },
];

describe("CategoryBar", () => {
  it("starts with All aisles and the menu icon, then each aisle, in a Grocery store", () => {
    render(<CategoryBar kind="Grocery" allHref="/g/aisles" items={AISLES} current="/g/aisles/fruit-veg" />);
    const bar = screen.getByRole("navigation", { name: "Aisles" });
    const links = within(bar).getAllByRole("link");
    expect(links.map((l) => l.textContent)).toEqual(["menuAll aisles", "Fruit & veg", "Dairy & eggs"]);
    expect(links.map((l) => l.getAttribute("href"))).toEqual(["/g/aisles", "/g/aisles/fruit-veg", "/g/aisles/dairy-eggs"]);
    expect(within(links[0]).getByText("menu")).toHaveAttribute("aria-hidden", "true");
  });

  it("underlines only the current page's link", () => {
    render(<CategoryBar kind="Grocery" allHref="/g/aisles" items={AISLES} current="/g/aisles/fruit-veg" />);
    expect(screen.getByRole("link", { name: "Fruit & veg" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Dairy & eggs" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: /All aisles/ })).not.toHaveAttribute("aria-current");
  });

  it("marks All aisles when the shopper is on the all aisles page", () => {
    render(<CategoryBar kind="Grocery" allHref="/g/aisles" items={AISLES} current="/g/aisles" />);
    expect(screen.getByRole("link", { name: /All aisles/ })).toHaveAttribute("aria-current", "page");
  });

  it("says Categories in any other store", () => {
    render(<CategoryBar kind="Home and decor" allHref="/h/categories" items={[{ label: "Living room", href: "/h/c/living" }]} />);
    const bar = screen.getByRole("navigation", { name: "Categories" });
    expect(within(bar).getByRole("link", { name: /All categories/ })).toHaveAttribute("href", "/h/categories");
    expect(within(bar).queryByText(/aisle/i)).toBeNull();
  });

  it("uses an icon the site's icon font carries", () => {
    expect(ICON_NAMES).toContain("menu");
  });

  it("keeps the approved design's values in its stylesheet, rule by rule", () => {
    const css = readFileSync(path.join(__dirname, "../components/storefront/CategoryBar.module.css"), "utf8");
    const block = (selector: string) => {
      const m = css.match(new RegExp(`(^|\\n)${selector.replace(/[.[\]]/g, "\\$&")} \\{([^}]*)\\}`));
      if (!m) throw new Error(`no ${selector} rule`);
      return m[2]
        .split(";")
        .map((d) => d.trim())
        .filter(Boolean)
        .sort();
    };
    expect(block(".bar")).toEqual(
      [
        "display: flex",
        "gap: 4px",
        "overflow-x: auto",
        "padding: 0 var(--gutter)",
        "border-bottom: 1px solid var(--border-default)",
      ].sort(),
    );
    expect(block(".link")).toEqual(
      [
        "display: flex",
        "align-items: center",
        "gap: 6px",
        "min-height: 44px",
        "padding: 0 12px",
        "white-space: nowrap",
        "font: 600 12px var(--font-sans)",
        "text-transform: uppercase",
        "letter-spacing: 0.08em",
        "color: var(--fg-muted)",
        "text-decoration: none",
        "border-bottom: 2px solid transparent",
      ].sort(),
    );
    expect(block(".link[aria-current]")).toEqual(["border-bottom-color: var(--fg-heading)", "color: var(--fg-heading)"]);
    expect(block(".link:hover")).toEqual(["text-decoration: none"]);
  });

  it("is a nav element, with the menu icon at 16px", () => {
    render(<CategoryBar kind="Grocery" allHref="/g/aisles" items={AISLES} />);
    const bar = screen.getByRole("navigation", { name: "Aisles" });
    expect(bar.tagName).toBe("NAV");
    expect(within(bar).getByText("menu").style.fontSize).toBe("16px");
  });

  it("matches the current page whatever its query, hash or trailing slash", () => {
    render(<CategoryBar kind="Grocery" allHref="/g/aisles" items={[{ label: "Fruit & veg", href: "/g/aisles/fruit-veg?sort=price" }]} current="/g/aisles/fruit-veg/" />);
    expect(screen.getByRole("link", { name: "Fruit & veg" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: /All aisles/ })).not.toHaveAttribute("aria-current");
  });

  it("marks nothing when the current page is unknown", () => {
    render(<CategoryBar kind="Grocery" allHref="/g/aisles" items={AISLES} current={null} />);
    for (const link of screen.getAllByRole("link")) expect(link).not.toHaveAttribute("aria-current");
  });

  it("only shows links inside the site", () => {
    render(
      <CategoryBar
        kind="Grocery"
        allHref="/g/aisles"
        items={[
          { label: "Away", href: "https://evil.example/x" },
          { label: "Proto", href: "//evil.example" },
          { label: "Slash", href: "/\\evil.example" },
          { label: "Pantry", href: "/g/aisles/pantry" },
        ]}
      />,
    );
    expect(screen.getAllByRole("link").map((l) => l.textContent)).toEqual(["menuAll aisles", "Pantry"]);
  });

  it("keeps two aisles with the same address apart", () => {
    render(<CategoryBar kind="Grocery" allHref="/g/aisles" items={[AISLES[0], AISLES[0]]} />);
    expect(screen.getAllByRole("link", { name: "Fruit & veg" })).toHaveLength(2);
  });
});

describe("pagePath and isSitePath", () => {
  it("drops the query, hash and trailing slashes", () => {
    expect(pagePath("/g/aisles/?a=1#top")).toBe("/g/aisles");
    expect(pagePath("/g//")).toBe("/g");
    expect(pagePath("/")).toBe("/");
    expect(pagePath("/?x=1")).toBe("/");
    expect(pagePath("")).toBeNull();
    expect(pagePath(null)).toBeNull();
  });

  it("accepts only a path on this site", () => {
    expect(isSitePath("/g/aisles")).toBe(true);
    expect(isSitePath("//evil.example")).toBe(false);
    expect(isSitePath("https://evil.example")).toBe(false);
    expect(isSitePath("javascript:alert(1)")).toBe(false);
    expect(isSitePath("/\\evil.example")).toBe(false);
  });
});

const product: SMProduct = {
  id: "p1",
  name: "Strawberries",
  price: 45,
  collection: "Fruit",
  image: "/a.jpg",
} as SMProduct;

describe("ProductGrid and the compact card", () => {
  it("lays out 2 across on a phone and 6 across from 720px, with the spec's gaps", () => {
    const css = readFileSync(path.join(__dirname, "../components/storefront/ProductGrid.module.css"), "utf8");
    expect(css).toMatch(/\.grid \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);[^}]*gap: 20px 12px;/);
    expect(css).toMatch(/@media \(min-width: 720px\) \{\s*\.grid \{[^}]*repeat\(6, minmax\(0, 1fr\)\);[^}]*gap: 28px 16px;/);
  });

  it("renders its cards", () => {
    render(
      <ProductGrid>
        <ProductCard product={product} size="compact" href="/g/p/p1" />
      </ProductGrid>,
    );
    expect(screen.getByRole("link", { name: /Strawberries/ })).toHaveAttribute("href", "/g/p/p1");
  });

  it("gives a compact card a square photo, an 8px gap and a 13px name at 1.3", () => {
    render(<ProductCard product={product} size="compact" />);
    const link = screen.getByRole("link");
    expect(link).toHaveStyle({ gap: "8px" });
    const img = screen.getByRole("img", { name: "Strawberries" });
    expect(img.parentElement).toHaveStyle({ aspectRatio: "1 / 1" });
    const name = screen.getByText("Strawberries", { selector: "span" });
    expect(name.style.fontSize).toBe("13px");
    expect(name.style.lineHeight).toBe("1.3");
  });

  it("keeps the standard card as it was", () => {
    render(<ProductCard product={product} />);
    expect(screen.getByRole("link")).toHaveStyle({ gap: "14px" });
    expect(screen.getByRole("img", { name: "Strawberries" }).parentElement).toHaveStyle({ aspectRatio: "3 / 4" });
    expect(screen.getByText("Strawberries", { selector: "span" }).style.lineHeight).toBe("");
  });

  it("shows the given line in the list layout too, in place of the detail and collection", () => {
    render(<ProductCard product={product} layout="list" detail="Box" kicker="Fruit · R90/kg" />);
    expect(screen.getByText("Fruit · R90/kg")).toBeInTheDocument();
    expect(screen.queryByText("Box · Fruit")).toBeNull();
  });

  it("ignores compact in the list layout", () => {
    render(<ProductCard product={product} layout="list" size="compact" />);
    expect(screen.getByRole("link")).toHaveStyle({ gap: "16px" });
    expect(screen.getByRole("img", { name: "Strawberries" }).parentElement).toHaveStyle({ aspectRatio: "3 / 4" });
  });

  it("shows the line it is given under the name, in place of the collection", () => {
    render(<ProductCard product={product} size="compact" kicker="Fruit · R90/kg" />);
    expect(screen.getByText("Fruit · R90/kg")).toBeInTheDocument();
    expect(screen.queryByText("Fruit")).toBeNull();
  });
});

describe("StoreShell with a category bar", () => {
  const contact = { email: null, whatsapp: null, instagram: null, facebook: null };
  const bar = { kind: "Grocery", allHref: "/g/aisles", items: AISLES };
  const shell = (node: ReactNode, showCart = true) => (
    <StoreCartProvider slug="g" products={[]} deliveryCents={0}>
      <StoreShell slug="g" name="Grocery" logo={null} announcement="Hi" categories={[]} contact={contact} categoryBar={bar} showCart={showCart}>
        {node}
      </StoreShell>
    </StoreCartProvider>
  );

  it("puts the bar right after the header, marking the page the shopper is on", () => {
    nav.pathname = "/g/aisles/dairy-eggs";
    render(shell(<main>page</main>));
    const header = screen.getByRole("banner");
    const barEl = screen.getByRole("navigation", { name: "Aisles" });
    expect(header.nextElementSibling).toBe(barEl);
    expect(within(barEl).getByRole("link", { name: "Dairy & eggs" })).toHaveAttribute("aria-current", "page");
  });

  it("leaves the bar out on a store on hold", () => {
    render(shell(<main>on hold</main>, false));
    expect(screen.queryByRole("navigation", { name: "Aisles" })).toBeNull();
  });

  it("shows no bar when the store gives none", () => {
    render(
      <StoreCartProvider slug="s" products={[]} deliveryCents={0}>
        <StoreShell slug="s" name="S" logo={null} announcement="Hi" categories={[]} contact={contact}>
          <main>x</main>
        </StoreShell>
      </StoreCartProvider>,
    );
    expect(screen.queryByRole("navigation", { name: /Aisles|Categories/ })).toBeNull();
  });
});
