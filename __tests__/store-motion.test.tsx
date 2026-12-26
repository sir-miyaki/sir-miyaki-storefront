// Store motion and waiting: product cards reveal gently, photos fade in once
// loaded (resting look unchanged), store pages show placeholders while they
// load, site links go through Next's Link so pages are fetched ahead, and the
// header logo only gets a label when one is passed.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => "/",
}));

import { ProductCard, SMButton, useImageFade } from "@/components/ui";
import { REVEAL_STAGGER_MS } from "@/components/ui/reveal";
import { ProductGrid } from "@/app/(home)/ProductGrid";
import { Header } from "@/components/shell/Header";
import { StoreSkeleton } from "@/components/storefront/StoreSkeleton";
import HomeLoading from "@/app/[store]/(home)/loading";
import ShopLoading from "@/app/[store]/shop/loading";
import ProductLoading from "@/app/[store]/p/[product]/loading";
import CartLoading from "@/app/[store]/cart/loading";
import CheckoutLoading from "@/app/[store]/checkout/loading";
import OrderLoading from "@/app/[store]/order/[ref]/loading";
import PayLoading from "@/app/[store]/pay/[ref]/loading";
import type { SMProduct } from "@/components/ui";

const product = (id: string, extra: Partial<SMProduct> = {}): SMProduct => ({
  id,
  name: `Piece ${id}`,
  price: 100,
  image: `https://images.unsplash.com/photo-${id}?w=700`,
  collection: "Core",
  ...extra,
});

function motionAllowed(allowed: boolean) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (q: string) => ({
      matches: q.includes("reduce") ? !allowed : false,
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    }),
  });
}

afterEach(() => {
  cleanup();
  // Drop the test's matchMedia, so jsdom's own (31 and later have one) is back.
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("useImageFade", () => {
  it("leaves a photo alone when the visitor asks for less motion", () => {
    motionAllowed(false);
    const img = document.createElement("img");
    Object.defineProperty(img, "complete", { value: false });
    const { result } = renderHook(() => {
      const fade = useImageFade();
      fade.ref.current = img;
      return fade;
    });
    expect(result.current.style).toEqual({});
  });

  it("hides a photo still loading after hydration, then shows it on load", () => {
    motionAllowed(true);
    function Photo({ complete }: { complete: boolean }) {
      const fade = useImageFade();
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          alt="photo"
          src="https://images.unsplash.com/photo-1"
          ref={(el) => {
            if (el) Object.defineProperty(el, "complete", { value: complete, configurable: true });
            fade.ref.current = el;
          }}
          onLoad={fade.onLoad}
          style={{ ...fade.style }}
        />
      );
    }
    render(<Photo complete={false} />);
    const img = screen.getByAltText("photo");
    expect(img.style.opacity).toBe("0");
    fireEvent.load(img);
    expect(img.style.opacity).toBe("");
  });

  it("never hides a photo that already loaded", () => {
    motionAllowed(true);
    function Photo() {
      const fade = useImageFade();
      return (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          alt="ready"
          src="https://images.unsplash.com/photo-2"
          ref={(el) => {
            if (el) Object.defineProperty(el, "complete", { value: true, configurable: true });
            fade.ref.current = el;
          }}
          style={{ ...fade.style }}
        />
      );
    }
    render(<Photo />);
    expect(screen.getByAltText("ready").style.opacity).toBe("");
  });
});

describe("product card", () => {
  it("is a link to the product, with its photo fading in only while loading", () => {
    render(<ProductCard product={product("a")} href="/shop-a/p/a" />);
    const link = screen.getByRole("link");
    expect(link).toHaveAttribute("href", "/shop-a/p/a");
    expect(screen.getByAltText("Piece a").style.opacity).toBe("");
  });

  it("still lets a caller open the product itself", () => {
    const onOpen = vi.fn();
    render(<ProductCard product={product("b")} onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("link"));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: "b" }));
  });
});

describe("product grid reveals", () => {
  it("wraps each card in a reveal, staggered across a row of three", () => {
    const { container } = render(
      <ProductGrid products={[product("1"), product("2"), product("3"), product("4")]} categories={[{ value: "all", label: "All" }]} />,
    );
    const wraps = Array.from(container.querySelectorAll<HTMLElement>("[data-reveal]"));
    expect(wraps).toHaveLength(4);
    expect(wraps.map((w) => w.style.transitionDelay)).toEqual(["", `${REVEAL_STAGGER_MS}ms`, `${2 * REVEAL_STAGGER_MS}ms`, ""]);
    // Server-rendered and reduced-motion state: everything visible at rest.
    expect(wraps.every((w) => w.dataset.reveal === "static")).toBe(true);
  });

  it("hides chips when a store has a single category", () => {
    render(<ProductGrid products={[product("1")]} categories={[{ value: "all", label: "All" }]} />);
    expect(screen.queryByRole("button", { name: /all/i })).toBeNull();
  });
});

describe("buttons that link", () => {
  it("send pages on this site through Next's Link and keep other addresses plain", () => {
    const { rerender } = render(<SMButton href="/kgosi-demo-bakery/shop">Shop</SMButton>);
    expect(screen.getByRole("link", { name: "Shop" })).toHaveAttribute("href", "/kgosi-demo-bakery/shop");
    rerender(<SMButton href="mailto:hello@example.com">Email</SMButton>);
    expect(screen.getByRole("link", { name: "Email" })).toHaveAttribute("href", "mailto:hello@example.com");
    rerender(<SMButton href="//elsewhere.example/x">Other</SMButton>);
    expect(screen.getByRole("link", { name: "Other" })).toHaveAttribute("href", "//elsewhere.example/x");
  });
});

describe("header logo label", () => {
  it("has no label of its own by default, so it takes its name from the seal", () => {
    render(<Header />);
    const logo = screen.getByRole("link", { name: /kgosi/i });
    expect(logo).not.toHaveAttribute("aria-label");
  });

  it("uses the label it is given", () => {
    render(<Header homeLabel="Bakery home" homeHref="/kgosi-demo-bakery" mark="Kgosi demo: Bakery" />);
    expect(screen.getByRole("link", { name: "Bakery home" })).toHaveAttribute("href", "/kgosi-demo-bakery");
  });
});

describe("store loading placeholders", () => {
  it.each(["home", "shop", "product", "cart"] as const)("draws the %s page shape with a status line", (kind) => {
    render(<StoreSkeleton kind={kind} />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading");
    expect(screen.getByTestId("store-skeleton")).toHaveAttribute("aria-busy", "true");
  });

  it("is what every store route shows while it loads", () => {
    for (const Loading of [HomeLoading, ShopLoading, ProductLoading, CartLoading, CheckoutLoading, OrderLoading, PayLoading]) {
      const { unmount } = render(<Loading />);
      expect(screen.getByTestId("store-skeleton")).toBeInTheDocument();
      unmount();
    }
  });
});

describe("reveal after hydration", () => {
  it("reveals a card below the fold when it scrolls into view", () => {
    motionAllowed(true);
    let fire: (hit: boolean) => void = () => {};
    class IO {
      constructor(cb: (e: { isIntersecting: boolean }[]) => void) {
        fire = (hit) => cb([{ isIntersecting: hit }]);
      }
      observe() {}
      disconnect() {}
    }
    vi.stubGlobal("IntersectionObserver", IO);
    const rect = vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ top: 5000 } as DOMRect);
    const { container } = render(<ProductGrid products={[product("9")]} categories={[{ value: "all", label: "All" }]} />);
    const wrap = container.querySelector<HTMLElement>("[data-reveal]")!;
    expect(wrap.dataset.reveal).toBe("waiting");
    act(() => fire(false));
    expect(wrap.dataset.reveal).toBe("waiting");
    act(() => fire(true));
    expect(wrap.dataset.reveal).toBe("shown");
    rect.mockRestore();
    vi.unstubAllGlobals();
  });
});
