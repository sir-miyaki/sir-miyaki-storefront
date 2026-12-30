// The store's cart context wraps every store page. Its first read of the
// browser's cart runs right after hydration. Run as an urgent update while a
// page's own code was still downloading, it made React throw away the
// server-drawn product page, show the loading outline and draw the page again:
// the product page's 220-360 ms long task on a phone (fix/pdp-tbt; measured on
// the real page in CI's trace, and reproduced by holding back the page's chunk
// in jsdom). The first read is therefore a transition; later reads (a tap, an
// update from another tab) stay urgent.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen } from "@testing-library/react";

const react = vi.hoisted(() => ({ transitions: 0 }));
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof import("react")>();
  return {
    ...actual,
    startTransition: (fn: () => void) => {
      react.transitions += 1;
      actual.startTransition(fn);
    },
  };
});

import { useCart } from "@/components/storefront/useCart";
import { CART_EVENT, cartKey } from "@/lib/shop/cart";

const SLUG = "kgosi-demo-streetwear";

function Probe() {
  const { lines, ready } = useCart(SLUG);
  return <p data-testid="cart">{ready ? `lines ${lines.length}` : "not read"}</p>;
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  react.transitions = 0;
});

describe("useCart's first read", () => {
  it("reads the browser's cart in a transition after hydration", async () => {
    localStorage.setItem(cartKey(SLUG), JSON.stringify([{ productId: "p1", size: "M", qty: 1 }]));
    await act(async () => {
      render(<Probe />);
    });
    expect(react.transitions).toBe(1);
    expect(screen.getByTestId("cart").textContent).toBe("lines 1");
  });

  it("keeps later reads urgent (no new transition)", async () => {
    await act(async () => {
      render(<Probe />);
    });
    expect(screen.getByTestId("cart").textContent).toBe("lines 0");
    localStorage.setItem(cartKey(SLUG), JSON.stringify([{ productId: "p1", size: "M", qty: 2 }]));
    act(() => {
      window.dispatchEvent(new CustomEvent(CART_EVENT, { detail: { slug: SLUG } }));
    });
    expect(screen.getByTestId("cart").textContent).toBe("lines 1");
    expect(react.transitions).toBe(1);
  });
});
