// Storefront client pieces in detail: share buttons, order summary, the
// once-only PayFast auto-submit, the break page, cart and checkout views and
// the store frame. No database: products are plain objects.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { ShareButtons } from "@/components/storefront/ShareButtons";
import { OrderSummary } from "@/components/storefront/OrderSummary";
import { AutoSubmit } from "@/components/storefront/AutoSubmit";
import { OnHold } from "@/components/storefront/OnHold";
import { CartView } from "@/components/storefront/CartView";
import { CheckoutForm, type CheckoutState } from "@/components/storefront/CheckoutForm";
import { StoreFrame } from "@/components/storefront/StoreFrame";
import type { StorefrontStore } from "@/lib/shop/store";

const SLUG = "comp-shop";
const KEY = `kgosi-cart:${SLUG}`;

const products = [
  { id: "p1", slug: "red hat", name: "Red Hat", priceCents: 25000, compareAtCents: null, imageUrl: null, stock: 3 },
  { id: "p2", slug: "mug", name: "Mug", priceCents: 10000, compareAtCents: 12000, imageUrl: null, stock: 0 },
  { id: "p3", slug: "tee", name: "Tee", priceCents: 5000, compareAtCents: null, imageUrl: null, stock: 50 },
];

const putCart = (lines: unknown) => window.localStorage.setItem(KEY, JSON.stringify(lines));
const storedCart = () => JSON.parse(window.localStorage.getItem(KEY) ?? "[]");

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
});

describe("ShareButtons", () => {
  const url = "https://kgosi.example/shop/p/red%20hat";

  it("links to WhatsApp and Facebook with the encoded address, and to the owner's WhatsApp", () => {
    render(<ShareButtons url={url} title="Red & Gold Hat" askNumber="27821234567" />);
    const wa = screen.getByRole("link", { name: "WhatsApp" });
    expect(wa).toHaveAttribute("href", `https://wa.me/?text=${encodeURIComponent(`Red & Gold Hat ${url}`)}`);
    expect(wa).toHaveAttribute("target", "_blank");
    expect(wa).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByRole("link", { name: "Facebook" })).toHaveAttribute(
      "href",
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    );
    expect(screen.getByRole("link", { name: "Ask on WhatsApp" })).toHaveAttribute(
      "href",
      `https://wa.me/27821234567?text=${encodeURIComponent(`Hi, I have a question about Red & Gold Hat: ${url}`)}`,
    );
    // Instagram has no share link, so shoppers are told to copy it.
    expect(screen.getByRole("status")).toHaveTextContent("For Instagram, copy the link");
  });

  it("hides the ask link without a number", () => {
    render(<ShareButtons url={url} title="Hat" askNumber={null} />);
    expect(screen.queryByRole("link", { name: "Ask on WhatsApp" })).toBeNull();
  });

  it("copies the link, or shows it when copying isn't allowed", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    try {
      render(<ShareButtons url={url} title="Hat" askNumber={null} />);
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
      });
      expect(writeText).toHaveBeenCalledWith(url);
      expect(screen.getByRole("status")).toHaveTextContent("Link copied.");
      cleanup();

      writeText.mockRejectedValueOnce(new Error("denied"));
      render(<ShareButtons url={url} title="Hat" askNumber={null} />);
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
      });
      expect(screen.getByRole("status")).toHaveTextContent(`Copy this link: ${url}`);
    } finally {
      // jsdom has no clipboard of its own: put it back as it was.
      delete (navigator as { clipboard?: unknown }).clipboard;
    }
  });
});

describe("OrderSummary", () => {
  const order = {
    reference: "KG-ABCDEFGHJK",
    subtotalCents: 35000,
    deliveryCents: 4000,
    totalCents: 39000,
    lines: [
      { id: "l1", name: "Hat", unitCents: 12500, qty: 2 },
      { id: "l2", name: "Mug", unitCents: 10000, qty: 1 },
    ],
  };

  it("lists lines and totals with paid delivery", () => {
    render(<OrderSummary order={order} />);
    const aside = screen.getByRole("complementary", { name: "Order summary" });
    expect(aside).toHaveTextContent("Order KG-ABCDEFGHJK");
    expect(screen.getByText("Hat × 2")).toBeInTheDocument();
    expect(screen.getByText("R250")).toBeInTheDocument();
    expect(screen.getByText("R40")).toBeInTheDocument();
    expect(screen.getByText("R390")).toBeInTheDocument();
  });

  it("says Free when there is no delivery fee", () => {
    render(<OrderSummary order={{ ...order, deliveryCents: 0, totalCents: 35000 }} />);
    expect(screen.getByText("Free")).toBeInTheDocument();
  });
});

describe("AutoSubmit", () => {
  it("submits the form once per order, even across page visits", () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});
    const page = (
      <>
        <form id="pf" />
        <AutoSubmit formId="pf" onceKey="KG-1" />
      </>
    );
    render(page);
    expect(submit).toHaveBeenCalledTimes(1);
    expect(window.sessionStorage.getItem("kgosi-pay:KG-1")).toBe("1");
    cleanup();
    render(page);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it("does nothing without the form, or when session storage is blocked", () => {
    const submit = vi.spyOn(HTMLFormElement.prototype, "submit").mockImplementation(() => {});
    render(<AutoSubmit formId="missing" onceKey="KG-2" />);
    expect(submit).not.toHaveBeenCalled();
    cleanup();

    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    render(
      <>
        <form id="pf" />
        <AutoSubmit formId="pf" onceKey="KG-3" />
      </>,
    );
    expect(submit).not.toHaveBeenCalled();
  });
});

describe("OnHold", () => {
  it("says the store is taking a break", () => {
    render(<OnHold name="Bakery" />);
    expect(screen.getByRole("heading", { name: "This store is taking a break" })).toBeInTheDocument();
    expect(screen.getByText("Bakery isn't taking orders right now. Please check back soon.")).toBeInTheDocument();
  });
});

describe("CartView", () => {
  const view = (canCheckout = true, deliveryCents = 0) => (
    <CartView slug={SLUG} products={products} deliveryCents={deliveryCents} canCheckout={canCheckout} />
  );
  const mount = async (node: React.ReactNode) => {
    await act(async () => {
      render(<>{node}</>);
    });
  };

  it("shows a loading note before the browser cart is read", () => {
    expect(renderToString(view())).toContain("Loading your cart…");
  });

  it("an empty cart offers to keep shopping", async () => {
    await mount(view());
    expect(screen.getByText("Your cart is empty.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Keep shopping" })).toHaveAttribute("href", `/${SLUG}`);
  });

  it("changes quantities within stock and removes lines", async () => {
    putCart([{ productId: "p1", qty: 1 }, { productId: "p3", qty: 2 }]);
    await mount(view(true, 4000));
    const groups = screen.getAllByRole("group");
    const hat = groups[0];
    const less = () => hat.querySelector('button[aria-label="One less"]') as HTMLButtonElement;
    const more = () => hat.querySelector('button[aria-label="One more"]') as HTMLButtonElement;
    expect(less()).toBeDisabled();
    // Product links are encoded.
    expect(screen.getByRole("link", { name: "Red Hat" })).toHaveAttribute("href", `/${SLUG}/p/red%20hat`);
    expect(screen.getByText("R390")).toBeInTheDocument(); // R250 + 2 × R50 + R40 delivery

    for (let i = 0; i < 2; i++) await act(async () => fireEvent.click(more()));
    expect(storedCart()).toEqual([{ productId: "p1", qty: 3 }, { productId: "p3", qty: 2 }]);
    // Three in stock: no more than three.
    expect(more()).toBeDisabled();
    await act(async () => fireEvent.click(less()));
    expect(storedCart()[0]).toEqual({ productId: "p1", qty: 2 });

    await act(async () => fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[1]));
    expect(storedCart()).toEqual([{ productId: "p1", qty: 2 }]);
  });

  it("flags sold-out and short items and blocks checkout", async () => {
    putCart([{ productId: "p1", qty: 5 }, { productId: "p2", qty: 1 }]);
    await mount(view());
    expect(screen.getByText("Only 3 left.")).toBeInTheDocument();
    expect(screen.getByText("Sold out. Please remove it to check out.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Checkout" })).toBeDisabled();
    expect(screen.queryByRole("link", { name: "Checkout" })).toBeNull();
  });

  it("tells the shopper about items the store no longer sells, and removes them", async () => {
    putCart([{ productId: "p3", qty: 1 }, { productId: "old1", qty: 1 }]);
    await mount(view());
    expect(screen.getByRole("status")).toHaveTextContent("One item in your cart is no longer available.");
    await act(async () => fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]));
    expect(storedCart()).toEqual([{ productId: "p3", qty: 1 }]);
    cleanup();

    putCart([{ productId: "p3", qty: 1 }, { productId: "old1", qty: 1 }, { productId: "old2", qty: 1 }]);
    await mount(view());
    expect(screen.getByRole("status")).toHaveTextContent("2 items in your cart are no longer available.");
  });

  it("says when the store isn't taking orders", async () => {
    putCart([{ productId: "p3", qty: 1 }]);
    await mount(view(false));
    expect(screen.getByText("This store isn't taking orders yet.")).toBeInTheDocument();
    expect(screen.getByText("Free")).toBeInTheDocument();
  });

  it("follows cart changes from other tabs", async () => {
    putCart([{ productId: "p3", qty: 1 }]);
    await mount(view());
    expect(screen.getByText("1")).toBeInTheDocument();
    putCart([{ productId: "p3", qty: 4 }]);
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: "someone-else" }));
    });
    expect(screen.getByText("1")).toBeInTheDocument();
    await act(async () => {
      window.dispatchEvent(new StorageEvent("storage", { key: KEY }));
    });
    expect(screen.getByText("4")).toBeInTheDocument();
  });
});

describe("CheckoutForm", () => {
  const form = (action: (s: CheckoutState, f: FormData) => Promise<CheckoutState>, deliveryCents = 0) => (
    <CheckoutForm slug={SLUG} products={products} deliveryCents={deliveryCents} action={action} />
  );

  it("shows a loading note, then an empty cart", async () => {
    expect(renderToString(form(async () => ({})))).toContain("Loading your cart…");
    await act(async () => {
      render(form(async () => ({})));
    });
    expect(screen.getByText("Your cart is empty.")).toBeInTheDocument();
  });

  it("shows every error the server sends back, linked to its field", async () => {
    putCart([{ productId: "p1", qty: 2 }]);
    const action = vi.fn(async () => ({
      error: "Please check the highlighted fields.",
      fieldErrors: { name: "Name needed", email: "Email needed", phone: "Phone bad", address: "Address needed" },
    }));
    let container!: HTMLElement;
    await act(async () => {
      ({ container } = render(form(action, 4000)));
    });
    expect(screen.getAllByText("R500")).toHaveLength(2); // line and subtotal
    expect(screen.getByText("R540")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Change cart" })).toHaveAttribute("href", `/${SLUG}/cart`);
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    expect(action).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("alert")).toHaveTextContent("Please check the highlighted fields.");
    for (const [label, key, msg] of [
      ["Your name", "name", "Name needed"],
      ["Email", "email", "Email needed"],
      ["Phone (optional)", "phone", "Phone bad"],
      ["Delivery address", "address", "Address needed"],
    ]) {
      const input = screen.getByLabelText(label);
      expect(input).toHaveAttribute("aria-invalid", "true");
      expect(input).toHaveAttribute("aria-describedby", `err-${key}`);
      expect(document.getElementById(`err-${key}`)).toHaveTextContent(msg);
    }
  });

  it("disables the button while the order is being placed", async () => {
    putCart([{ productId: "p3", qty: 1 }]);
    let finish!: (s: CheckoutState) => void;
    const action = () => new Promise<CheckoutState>((resolve) => (finish = resolve));
    let container!: HTMLElement;
    await act(async () => {
      ({ container } = render(form(action)));
    });
    expect(screen.getByLabelText("Phone (optional)")).not.toHaveAttribute("aria-invalid");
    await act(async () => {
      fireEvent.submit(container.querySelector("form")!);
    });
    expect(screen.getByRole("button", { name: "Placing your order…" })).toBeDisabled();
    await act(async () => finish({}));
    expect(screen.getByRole("button", { name: "Continue to payment" })).toBeEnabled();
  });
});

describe("StoreFrame", () => {
  const base = {
    id: "s1",
    slug: SLUG,
    name: "Frame Shop",
    isDemo: false,
    status: "open",
    colorPrimary: "#123456",
    colorAccent: "#654321",
    colorBackground: "#FFFFFF",
    fontPairing: "modern",
    logoUrl: "https://cdn.example.com/logo.png",
    contactEmail: null,
    whatsapp: null,
    instagram: null,
    facebook: "https://www.facebook.com/frameshop",
  } as unknown as StorefrontStore;

  it("shows the logo, the Facebook link and no demo note", () => {
    render(
      <StoreFrame store={base}>
        <p>kids</p>
      </StoreFrame>,
    );
    expect(screen.getByRole("img", { name: "Frame Shop" })).toHaveAttribute("src", "https://cdn.example.com/logo.png");
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.getByRole("link", { name: "Facebook" })).toHaveAttribute("href", "https://www.facebook.com/frameshop");
    expect(screen.queryByRole("link", { name: "WhatsApp" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Instagram" })).toBeNull();
    expect(screen.queryByRole("link", { name: /@/ })).toBeNull();
    expect(screen.getByRole("link", { name: /^Cart/ })).toBeInTheDocument();
  });

  it("can hide the cart and shows a contact email", () => {
    render(
      <StoreFrame store={{ ...base, contactEmail: "hi@example.com", logoUrl: null } as StorefrontStore} showCart={false}>
        <p>kids</p>
      </StoreFrame>,
    );
    expect(screen.queryByRole("link", { name: /^Cart/ })).toBeNull();
    expect(screen.getByRole("link", { name: "hi@example.com" })).toHaveAttribute("href", "mailto:hi@example.com");
    expect(screen.getByRole("link", { name: "Frame Shop" })).toHaveAttribute("href", `/${SLUG}`);
  });

  it("marks a demo store and links its WhatsApp and Instagram", () => {
    render(
      <StoreFrame store={{ ...base, isDemo: true, whatsapp: "+27 82 123 4567", instagram: "@frameshop", facebook: null } as StorefrontStore}>
        <p>kids</p>
      </StoreFrame>,
    );
    expect(screen.getByRole("note")).toHaveTextContent("nothing is charged");
    expect(screen.getByRole("link", { name: "WhatsApp" })).toHaveAttribute("href", "https://wa.me/27821234567");
    expect(screen.getByRole("link", { name: "Instagram" })).toHaveAttribute("href", "https://www.instagram.com/frameshop");
    expect(screen.queryByRole("link", { name: "Facebook" })).toBeNull();
  });
});
