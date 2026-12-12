/**
 * Mobile-friendly pass — phone-size contracts (360 / 390 / 414px, tablet 768px).
 *
 *  1. Product cards open the product page from a tap, even with no onOpen
 *     handler (home + /shop previously linked to "#" and did nothing).
 *  2. A tap does not swap the card photo first; a mouse hover still does.
 *  3. globals.css: 16px fields under 720px (stops iOS zoom), no sideways page
 *     scroll, and a --gutter of 20px on small phones / 28px from 460px.
 *  4. The /shop filter drawer shows one "Filter" heading, with its close button.
 *  5. Checkout step bodies drop their 38px indent on small phones only.
 */
import { describe, it, expect, afterEach } from "vitest";
import { render, screen, cleanup, fireEvent, waitFor } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";

import { ProductCard, type SMProduct } from "@/components/ui";
import CollectionPage from "@/app/shop/page";

afterEach(cleanup);

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

const base: SMProduct = {
  id: "p1",
  name: "Shadow Cell Hoodie",
  collection: "Drop 002 · Shadow Cell",
  price: 1850,
  image: "https://example.com/a.jpg",
  hoverImage: "https://example.com/b.jpg",
};

describe("ProductCard on phones", () => {
  it("links to the product page when no onOpen handler is given", () => {
    render(<ProductCard product={base} />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/product/p1");
  });

  it("encodes the product id in the link", () => {
    render(<ProductCard product={{ ...base, id: "a b" }} />);
    expect(screen.getByRole("link")).toHaveAttribute("href", "/product/a%20b");
  });

  it("does not swap the photo on a tap, but still does on mouse hover", () => {
    const { container, unmount } = render(<ProductCard product={base} />);
    const img = container.querySelector("img") as HTMLImageElement;
    const link = screen.getByRole("link");
    fireEvent.touchStart(link);
    fireEvent.mouseEnter(link);
    expect(img.getAttribute("src")).toBe(base.image);
    unmount();

    const again = render(<ProductCard product={base} />);
    const img2 = again.container.querySelector("img") as HTMLImageElement;
    fireEvent.mouseEnter(screen.getByRole("link"));
    expect(img2.getAttribute("src")).toBe(base.hoverImage);
  });
});

describe("globals.css phone rules", () => {
  const css = read("app/globals.css");

  it("keeps form fields at 16px under 720px so iOS does not zoom", () => {
    expect(css).toMatch(
      /@media \(max-width: 719px\)\s*\{[^}]*input, select, textarea\s*\{\s*font-size: 16px !important;/,
    );
  });

  it("stops sideways page scroll on phones", () => {
    expect(css).toMatch(/html, body\s*\{\s*overflow-x: clip;/);
  });

  it("uses a 28px gutter from 460px and 20px on small phones", () => {
    expect(css).toMatch(/:root\s*\{\s*--gutter: 28px;/);
    expect(css).toMatch(/@media \(max-width: 459px\)\s*\{\s*:root\s*\{\s*--gutter: 20px;/);
  });

  it("page sections use the shared gutter instead of a fixed 28px", () => {
    for (const rel of [
      "app/(home)/Hero.tsx",
      "app/(home)/ProductGrid.tsx",
      "components/shell/Newsletter.tsx",
      "components/shell/Footer.tsx",
      "app/_components/PageHead.tsx",
      "app/cart/Cart.module.css",
      "app/checkout/Checkout.module.css",
    ]) {
      expect(read(rel), rel).toMatch(/var\(--gutter\)/);
    }
  });
});

describe("/shop filter drawer", () => {
  it("shows a single Filter heading with the close button beside it", async () => {
    render(<CollectionPage />);
    const toggle = await screen.findByRole("button", { name: /^Filter/i });
    await waitFor(() => expect(screen.queryByText("Loading…")).not.toBeInTheDocument());
    fireEvent.click(toggle);
    const dialog = screen.getByRole("dialog", { name: /Filters/i });
    const headings = Array.from(dialog.querySelectorAll("*")).filter(
      (el) => el.children.length === 0 && /^Filter( · \d+)?$/.test(el.textContent ?? ""),
    );
    expect(headings).toHaveLength(1);
    expect(dialog.querySelector('button[aria-label="Close"]')).not.toBeNull();
  });
});

describe("checkout on small phones", () => {
  it("indents step bodies only from 460px up", () => {
    const css = read("app/checkout/Checkout.module.css");
    expect(css).toMatch(/\.stepBody\s*\{\s*padding-left: 0;/);
    expect(css).toMatch(/@media \(min-width: 460px\)\s*\{\s*\.stepBody\s*\{\s*padding-left: 38px;/);
    expect(read("app/checkout/CheckoutStep.tsx")).toMatch(/className=\{styles\.stepBody\}/);
  });
});
