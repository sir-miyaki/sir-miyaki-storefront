/**
 * Spec 0012 — Design system & app shell (Frontend), jsdom layer.
 *
 * AC3: "Header/Footer/AnnouncementBar render and are responsive
 *       (<=720px collapse behavior)."
 * AC5: "App root carries data-theme='base'; layout wraps all routes."
 *
 * Render-level assertions for the shell chrome + verbatim copy, plus static
 * checks on Header.module.css for the README responsive contract (mobile-first
 * base + the >720px desktop breakpoint) and on app/layout.tsx for the wrapping.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";
import type { ReactElement } from "react";

// Header uses next/navigation usePathname + next/link.
let mockPathname = "/";
vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
}));
// The root layout reads the page's path to pick the icon font (no request here).
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("next/link", () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

import { AnnouncementBar } from "@/components/shell/AnnouncementBar";
import { Header } from "@/components/shell/Header";
import { Footer } from "@/components/shell/Footer";
import { Newsletter } from "@/components/shell/Newsletter";
import RootLayout from "@/app/layout";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

afterEach(cleanup);
beforeEach(() => {
  mockPathname = "/";
});

describe("AC3 — AnnouncementBar renders verbatim copy", () => {
  it("shows the exact prototype announcement string", () => {
    render(<AnnouncementBar />);
    expect(
      screen.getByText(
        "Drop 002 — Shadow Cell · Friday 18:00 SAST · Free shipping over R1500",
      ),
    ).toBeInTheDocument();
  });
});

describe("AC3 — Header renders verbatim nav + links to the route map", () => {
  it("renders the four primary nav links to their BACKEND.md §2 routes", () => {
    render(<Header />);
    const expected: Array<[RegExp, string]> = [
      [/^Shop$/, "/shop"],
      [/^Drops$/, "/drops"],
      [/^Lookbook$/, "/lookbook"],
      [/^Journal$/, "/journal"],
    ];
    for (const [name, href] of expected) {
      const link = screen.getByRole("link", { name });
      expect(link).toHaveAttribute("href", href);
    }
  });

  it("renders the Kgosi wordmark linking home", () => {
    render(<Header />);
    const logo = screen.getByRole("link", { name: /kgosi/i });
    expect(logo).toHaveAttribute("href", "/");
  });

  it("renders the icon cluster (search / wishlist / account / cart) with hrefs", () => {
    render(<Header />);
    // Spec 0023 wires the header search icon to the /search overlay route (was /shop).
    expect(screen.getByRole("link", { name: /search/i })).toHaveAttribute("href", "/search");
    expect(screen.getByRole("link", { name: /wishlist/i })).toHaveAttribute("href", "/wishlist");
    expect(screen.getByRole("link", { name: /account/i })).toHaveAttribute("href", "/account");
    expect(screen.getByRole("link", { name: /cart/i })).toHaveAttribute("href", "/cart");
  });

  it("marks the active route via aria/active class when pathname matches", () => {
    mockPathname = "/shop";
    const { container } = render(<Header />);
    const shop = screen.getByRole("link", { name: /^Shop$/ });
    // active link carries an extra (non-empty) class beyond the base navLink
    expect(shop.className.split(" ").length).toBeGreaterThan(1);
    expect(container).toBeTruthy();
  });

  it("renders cart/wishlist count badges only when counts > 0", () => {
    const { rerender } = render(<Header cartCount={0} wishCount={0} />);
    expect(screen.queryByText("3")).toBeNull();
    rerender(<Header cartCount={3} wishCount={2} />);
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
  });
});

describe("AC3 — Footer renders verbatim columns + legal links", () => {
  it("renders the three column headings", () => {
    render(<Footer />);
    expect(screen.getByText("Shop")).toBeInTheDocument();
    expect(screen.getByText("Help")).toBeInTheDocument();
    expect(screen.getByText("Brand")).toBeInTheDocument();
  });

  it("renders the brand wordmark and copyright line", () => {
    render(<Footer />);
    expect(screen.getByText("Kgosi")).toBeInTheDocument();
    expect(screen.getByText(/© 2026 Kgosi · Johannesburg/)).toBeInTheDocument();
  });

  it("wires footer nav items to the route map (incl. policy slugs)", () => {
    render(<Footer />);
    expect(screen.getByRole("link", { name: "Shop all" })).toHaveAttribute("href", "/shop");
    expect(screen.getByRole("link", { name: "Size guide" })).toHaveAttribute("href", "/size-guide");
    expect(screen.getByRole("link", { name: "Shipping & returns" })).toHaveAttribute(
      "href",
      "/policy/shipping",
    );
    // The legal links go to Kgosi's own privacy notice and terms.
    expect(screen.getByRole("link", { name: "POPIA" })).toHaveAttribute("href", "/privacy#popia");
    expect(screen.getByRole("link", { name: "Terms" })).toHaveAttribute("href", "/terms");
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
  });
});

describe("AC3 — Newsletter band (shell) renders verbatim copy", () => {
  it("shows the headline + body copy and a join CTA", () => {
    render(<Newsletter />);
    expect(screen.getByText("Early access to every drop")).toBeInTheDocument();
    expect(
      screen.getByText("No noise. A message when something releases, and nothing else."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /join/i })).toBeInTheDocument();
  });
});

describe("AC3 — Header responsive contract (Header.module.css)", () => {
  const css = read("components/shell/Header.module.css");

  it("is mobile-first: base .inner wraps (flex-wrap) for the stacked bar", () => {
    expect(css).toMatch(/\.inner\s*\{[^}]*flex-wrap:\s*wrap/s);
  });

  it("nav strip is full-width + horizontally scrollable on mobile (base)", () => {
    expect(css).toMatch(/\.nav\s*\{[^}]*flex:\s*1 1 100%/s);
    expect(css).toMatch(/\.nav\s*\{[^}]*overflow-x:\s*auto/s);
  });

  it("collapses at the >720px desktop breakpoint (min-width: 721px)", () => {
    expect(css).toMatch(/@media\s*\(min-width:\s*721px\)/);
    const desktop = css.slice(css.indexOf("min-width: 721px"));
    expect(desktop).toMatch(/\.inner\s*\{[^}]*flex-wrap:\s*nowrap/s);
    expect(desktop).toMatch(/height:\s*64px/);
  });

  it("icon buttons keep a >=40px target and nav links a >=44px hit area", () => {
    expect(css).toMatch(/\.iconBtn\s*\{[^}]*width:\s*40px/s);
    expect(css).toMatch(/\.iconBtn\s*\{[^}]*height:\s*40px/s);
    expect(css).toMatch(/\.navLink\s*\{[^}]*min-height:\s*44px/s);
  });
});

describe("AC5 — root layout carries data-theme=base and wraps every route", () => {
  it("RootLayout returns <html data-theme='base'>", async () => {
    const el = (await RootLayout({ children: null })) as ReactElement<Record<string, unknown>>;
    expect(el.type).toBe("html");
    expect(el.props["data-theme"]).toBe("base");
  });

  it("applies the next/font variable classes on <html>", async () => {
    const el = (await RootLayout({ children: null })) as ReactElement<{ className?: string }>;
    expect(typeof el.props.className).toBe("string");
    expect(el.props.className?.length).toBeGreaterThan(0);
  });

  // Each area brings its own chrome (Kgosi site, CRM and dashboard, each
  // store). The root mounts only the staging bar, the page, and the original
  // shop's POPIA cookie banner, as the original shop did.
  it("layout renders {children} straight after <StagingBanner /> and mounts the cookie banner", () => {
    const src = read("app/layout.tsx");
    expect(src).toMatch(/<StagingBanner \/>\s*\{children\}/);
    expect(src).toMatch(/<CookieBanner \/>/);
    for (const old of ["AnnouncementBar", "HeaderConnected", "Footer", "CartDrawer"]) {
      expect(src, `layout mounts ${old}`).not.toMatch(new RegExp(`<${old}\\b`));
    }
  });

  it("layout links the Material Symbols stylesheet in <head>", () => {
    const src = read("app/layout.tsx");
    expect(src).toMatch(/MATERIAL_SYMBOLS_HREF/);
    expect(src).toMatch(/<link[^>]*rel="stylesheet"[^>]*href=\{onStore \? STORE_SYMBOLS_HREF : MATERIAL_SYMBOLS_HREF\}/);
    // The icon font comes from this site, so the page opens no connection to Google.
    expect(src).not.toMatch(/fonts\.googleapis\.com|fonts\.gstatic\.com/);
  });
});
