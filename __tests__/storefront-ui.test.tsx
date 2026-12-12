// Storefront client pieces: the frame, the cart (localStorage) and checkout form.
import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { StoreFrame } from "@/components/storefront/StoreFrame";
import { CartView } from "@/components/storefront/CartView";
import { CheckoutForm } from "@/components/storefront/CheckoutForm";
import { AddToCart } from "@/components/storefront/AddToCart";
import { ProductCard } from "@/components/storefront/ProductCard";
import type { StorefrontStore } from "@/lib/shop/store";

const store = {
  id: "s1",
  slug: "ui-shop",
  name: "UI Shop",
  isDemo: true,
  status: "open",
  colorPrimary: "#123456",
  colorAccent: "nope",
  colorBackground: "#FFFFFF",
  fontPairing: "classic",
  logoUrl: "javascript:alert(1)",
  contactEmail: "hello@example.com",
  whatsapp: "0821234567",
  instagram: "@uishop",
  facebook: "https://evil.example/page",
} as unknown as StorefrontStore;

const products = [
  { id: "p1", slug: "hat", name: "Hat", priceCents: 25000, compareAtCents: 30000, imageUrl: null, stock: 3 },
  { id: "p2", slug: "mug", name: "Mug", priceCents: 10000, compareAtCents: null, imageUrl: null, stock: 0 },
];

afterEach(() => {
  cleanup();
  window.localStorage.clear();
});

describe("StoreFrame", () => {
  it("shows the demo note, safe links only, and the Kgosi link", () => {
    render(
      <StoreFrame store={store}>
        <p>content</p>
      </StoreFrame>,
    );
    expect(screen.getByRole("note")).toHaveTextContent("This is a Kgosi demo store");
    expect(screen.getByRole("link", { name: "UI Shop" })).toHaveAttribute("href", "/ui-shop");
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", "https://wa.me/27821234567");
    expect(screen.getByRole("link", { name: "Instagram" })).toHaveAttribute("href", "https://www.instagram.com/uishop");
    expect(screen.queryByRole("link", { name: "Facebook" })).toBeNull();
    expect(screen.getByRole("link", { name: "Store runs on Kgosi" })).toHaveAttribute("href", "/");
  });
});

describe("cart", () => {
  it("product card shows sale and sold out", () => {
    render(
      <ul>
        <ProductCard slug="ui-shop" product={products[0]} />
        <ProductCard slug="ui-shop" product={products[1]} />
      </ul>,
    );
    expect(screen.getByText("Sale")).toBeInTheDocument();
    expect(screen.getByText("Sold out")).toBeInTheDocument();
  });

  it("adds to the cart without storing prices, and the cart totals with delivery", async () => {
    render(<AddToCart slug="ui-shop" productId="p1" stock={3} />);
    fireEvent.click(screen.getByRole("button", { name: "One more" }));
    fireEvent.click(screen.getByRole("button", { name: "Add to cart" }));
    expect(JSON.parse(window.localStorage.getItem("kgosi-cart:ui-shop")!)).toEqual([{ productId: "p1", qty: 2 }]);
    cleanup();

    await act(async () => {
      render(<CartView slug="ui-shop" products={products} deliveryCents={9500} canCheckout />);
    });
    expect(screen.getByText("R500")).toBeInTheDocument();
    expect(screen.getByText("R595")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Checkout" })).toHaveAttribute("href", "/ui-shop/checkout");
  });

  it("checkout form carries only ids and quantities", async () => {
    window.localStorage.setItem("kgosi-cart:ui-shop", JSON.stringify([{ productId: "p1", qty: 1, priceCents: 1 }]));
    let container!: HTMLElement;
    await act(async () => {
      ({ container } = render(
        <CheckoutForm slug="ui-shop" products={products} deliveryCents={0} action={async () => ({})} />,
      ));
    });
    const hidden = container.querySelector('input[name="lines"]') as HTMLInputElement;
    expect(JSON.parse(hidden.value)).toEqual([{ productId: "p1", qty: 1 }]);
    expect(screen.getByLabelText("Delivery address")).toBeRequired();
  });
});
