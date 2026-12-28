/**
 * fix/pdp-blocking-time: the long link lists on store pages (product cards,
 * the category bar, the header's nav strip and the footer) render with
 * prefetch off, so a page in view doesn't fetch and parse a router payload
 * for every link after load. The logo, the header icons and "Back to shop"
 * keep Next's default prefetch.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, cleanup } from "@testing-library/react";
import type { ReactNode } from "react";

vi.mock("next/navigation", () => ({ usePathname: () => "/kgosi-demo-streetwear/p/tee-x9" }));
vi.mock("next/link", () => ({
  default: ({ children, href, prefetch, ...rest }: { children: ReactNode; href: string; prefetch?: boolean | null }) => (
    <a href={href} data-prefetch={prefetch === false ? "off" : "default"} {...rest}>
      {children}
    </a>
  ),
}));

import { ProductCard } from "@/components/ui/ProductCard";
import { CategoryBar } from "@/components/storefront/CategoryBar";
import { Header } from "@/components/shell/Header";
import { Footer } from "@/components/shell/Footer";

afterEach(cleanup);

const prefetchOf = (root: HTMLElement, href: string) =>
  root.querySelector(`a[href="${href}"]`)?.getAttribute("data-prefetch");

describe("store link lists render without prefetch", () => {
  it("product cards", () => {
    const { container } = render(
      <ProductCard
        product={{ id: "p-x9", name: "Tee x9", collection: "Tops", price: 450, image: "/x9.jpg" }}
        href="/kgosi-demo-streetwear/p/tee-x9"
      />,
    );
    expect(prefetchOf(container, "/kgosi-demo-streetwear/p/tee-x9")).toBe("off");
  });

  it("every category bar link", () => {
    const { container } = render(
      <CategoryBar
        kind="Streetwear"
        allHref="/s-x9/shop"
        items={[
          { label: "Tops", href: "/s-x9/shop?category=Tops" },
          { label: "Caps", href: "/s-x9/shop?category=Caps" },
        ]}
      />,
    );
    const links = [...container.querySelectorAll("a")];
    expect(links).toHaveLength(3);
    for (const a of links) expect(a.getAttribute("data-prefetch")).toBe("off");
  });

  it("the footer's site links", () => {
    const { container } = render(
      <Footer columns={[{ heading: "Shop", items: [{ label: "Shop all", href: "/s-x9/shop" }, { label: "Cart", href: "/s-x9/cart" }] }]} />,
    );
    expect(prefetchOf(container, "/s-x9/shop")).toBe("off");
    expect(prefetchOf(container, "/s-x9/cart")).toBe("off");
  });

  it("the header's nav strip, while the logo keeps the default", () => {
    const { container } = render(
      <Header nav={[{ label: "Shop", href: "/s-x9/shop" }, { label: "Tops", href: "/s-x9/shop?category=Tops" }]} homeHref="/s-x9" />,
    );
    const nav = container.querySelector('nav[aria-label="Primary"]') as HTMLElement;
    const navLinks = [...nav.querySelectorAll("a")];
    expect(navLinks).toHaveLength(2);
    for (const a of navLinks) expect(a.getAttribute("data-prefetch")).toBe("off");
    expect(container.querySelector('a[href="/s-x9"]')?.getAttribute("data-prefetch")).toBe("default");
  });
});
