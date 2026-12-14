/**
 * The Kgosi app frame (CRM and owner dashboard) and the sign-in screen use the
 * original storefront's chrome: the original header with the seal alone, the
 * original account tab sidebar, the original footer, and the original
 * photo-and-form sign-in split.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, within } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";

let mockPathname = "/dashboard/shop/products/abc";
vi.mock("next/navigation", () => ({ usePathname: () => mockPathname }));

import { AppShell, headerLinks } from "@/components/platform/AppShell";
import { SectionNav, activeHref } from "@/components/platform/SectionNav";
import { AuthSplit, AUTH_PHOTO } from "@/components/auth/AuthSplit";

afterEach(cleanup);

const LINKS = [
  { href: "/dashboard/shop", label: "Overview" },
  { href: "/dashboard/shop/products", label: "Products" },
  { href: "/dashboard", label: "All stores" },
];

describe("SectionNav", () => {
  it("marks the longest matching link as the page you are on", () => {
    expect(activeHref("/dashboard/shop/products/abc", LINKS)).toBe("/dashboard/shop/products");
    expect(activeHref("/dashboard/shop", LINKS)).toBe("/dashboard/shop");
    expect(activeHref("/dashboard", LINKS)).toBe("/dashboard");
    expect(activeHref("/crm", LINKS)).toBeNull();
  });

  it("renders the links with aria-current on the active one", () => {
    mockPathname = "/dashboard/shop/products/abc";
    render(<SectionNav links={LINKS} />);
    const nav = screen.getByRole("navigation", { name: "Sections" });
    expect(within(nav).getByRole("link", { name: "Products" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Overview" })).not.toHaveAttribute("aria-current");
  });

  it("copes with no pathname", () => {
    mockPathname = null as unknown as string;
    render(<SectionNav links={LINKS} />);
    expect(screen.getByRole("link", { name: "Overview" })).not.toHaveAttribute("aria-current");
    mockPathname = "/";
  });
});

describe("AppShell", () => {
  it("shows the seal alone in the header, with no word beside it", () => {
    render(
      <AppShell area="Kgosi CRM" nav={LINKS} who="owner@example.com">
        <p>Body</p>
      </AppShell>,
    );
    const home = screen.getByRole("link", { name: "Kgosi" });
    expect(home).toHaveAttribute("href", "/dashboard");
    // Only the seal artwork is inside the link: no text element beside it.
    expect(home.children).toHaveLength(1);
    expect(home.children[0].tagName.toLowerCase()).toBe("svg");
    // The word only appears inside the seal's own ring artwork.
    for (const el of screen.queryAllByText(/KGOSI/)) expect(el.closest("svg")).not.toBeNull();
  });

  it("links the header to your stores once signed in, else to prices", () => {
    expect(headerLinks(true)).toEqual([{ href: "/dashboard", label: "My stores" }]);
    expect(headerLinks(false)).toEqual([{ href: "/pricing", label: "Pricing" }]);
    render(
      <AppShell>
        <p>Body</p>
      </AppShell>,
    );
    expect(screen.getByRole("link", { name: "Pricing" })).toHaveAttribute("href", "/pricing");
    expect(screen.getByRole("link", { name: "Account" })).toHaveAttribute("href", "/signin");
    expect(screen.getByRole("link", { name: "Refund policy" })).toHaveAttribute("href", "/refunds");
  });

  it("keeps the side column for an area with no links", () => {
    render(
      <AppShell area="New store">
        <p>Body</p>
      </AppShell>,
    );
    expect(screen.getByText("New store")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Sections" })).toBeNull();
  });
});

describe("AuthSplit", () => {
  it("is the original sign-in split: photo, kicker, heading and the tab strip", () => {
    render(
      <AuthSplit
        kicker="Kgosi"
        title="Sign in"
        titleId="t"
        tabs={[{ label: "Sign in" }, { label: "Create", href: "/signup" }]}
      >
        <form aria-label="form" />
      </AuthSplit>,
    );
    expect(screen.getByRole("heading", { level: 1, name: "Sign in" })).toBeInTheDocument();
    expect(document.querySelector("img")?.getAttribute("src")).toBe(AUTH_PHOTO);
    const tabs = screen.getByRole("navigation", { name: "Sign in or create an account" });
    expect(within(tabs).getByText("Sign in")).toHaveAttribute("aria-current", "page");
    expect(within(tabs).getByRole("link", { name: "Create" })).toHaveAttribute("href", "/signup");
  });
});

describe("original styles only", () => {
  const ROOT = path.resolve(__dirname, "..");
  const css = ["components/platform/platform.module.css", "components/auth/auth.module.css"].map((f) =>
    fs.readFileSync(path.join(ROOT, f), "utf8"),
  );

  it("uses no colour, font or radius of its own, only the original tokens", () => {
    for (const text of css) {
      const body = text.replace(/\/\*[\s\S]*?\*\//g, "");
      expect(body).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(body).not.toMatch(/rgba?\(/);
      expect(body).not.toMatch(/font-family:\s*(?!\s|var\(--font-(sans|display|mono)\))/);
      expect(body).not.toMatch(/border-radius:\s*(?!\s|var\(--radius-(sm|md)\))/);
    }
  });

  it("has no wordmark style left in the app frame", () => {
    expect(css[0]).not.toMatch(/wordmark/);
  });
});
