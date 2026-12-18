// A store's Collection page (the original shop's browse design) and its
// checkout steps, as client pieces: browse state in the URL, filters, the
// drawer, and the checkout form's own checks and the server's answers.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({
    push: vi.fn(),
    refresh: vi.fn(),
    back: vi.fn(),
    replace: vi.fn(),
  }),
  usePathname: () => "/",
}));

import { StoreCollection } from "@/components/storefront/StoreCollection";
import {
  CheckoutForm,
  joinAddress,
  showGeneralError,
  type CheckoutState,
} from "@/components/storefront/CheckoutForm";
import { StoreCartProvider } from "@/components/storefront/StoreCartProvider";
import { toSMProduct, type ViewProduct } from "@/lib/shop/view";

const SLUG = "ui-shop";

const product = (over: Partial<ViewProduct>): ViewProduct => ({
  id: "p",
  slug: "p",
  name: "P",
  priceCents: 1000,
  compareAtCents: null,
  imageUrl: null,
  hoverImageUrl: null,
  galleryUrls: [],
  tag: "",
  category: "",
  stock: 5,
  createdAt: "2026-01-01T00:00:00Z",
  sizes: [],
  ...over,
});

const products: ViewProduct[] = [
  product({
    id: "p1",
    slug: "hat",
    name: "Red Hat",
    priceCents: 25000,
    stock: 3,
    category: "Hats",
    createdAt: "2026-03-01T00:00:00Z",
  }),
  product({
    id: "p2",
    slug: "mug",
    name: "Clay Mug",
    priceCents: 10000,
    stock: 0,
    category: "Kitchen",
    createdAt: "2026-02-01T00:00:00Z",
  }),
  product({
    id: "p3",
    slug: "tee",
    name: "Tee",
    priceCents: 5000,
    stock: 6,
    category: "Tops",
    sizes: [
      { label: "S", stock: 0 },
      { label: "M", stock: 6 },
    ],
  }),
];
const items = products.map(toSMProduct);
const categories = ["Hats", "Kitchen", "Tops"];

const names = () =>
  [...document.querySelectorAll("a[href^='/ui-shop/p/']")]
    .map((a) => a.textContent ?? "")
    .map((t) => products.find((p) => t.includes(p.name))?.name)
    .filter((n, i, all) => n && all.indexOf(n) === i);

async function mount(node: ReactNode) {
  await act(async () => {
    render(<>{node}</>);
  });
}

async function click(el: Element) {
  await act(async () => {
    fireEvent.click(el);
  });
}

beforeEach(() => {
  window.history.replaceState(null, "", `/${SLUG}/shop`);
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("StoreCollection", () => {
  it("lists the store's products with their links, and filters by category in the URL", async () => {
    await mount(
      <StoreCollection slug={SLUG} products={items} categories={categories} />,
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "The Collection" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Shop all — 3 pieces")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("3 results");
    expect(names()).toEqual(["Red Hat", "Clay Mug", "Tee"]);

    const nav = screen.getByRole("navigation", { name: "Shop categories" });
    const hats = within(nav).getByRole("link", { name: /Hats/ });
    expect(hats).toHaveAttribute("href", `/${SLUG}/shop?category=Hats`);
    expect(within(nav).getByRole("link", { name: /All/ })).toHaveAttribute(
      "aria-current",
      "page",
    );

    await click(hats);
    expect(hats).toHaveAttribute("aria-current", "page");
    expect(window.location.search).toBe("?category=Hats");
    expect(
      screen.getByRole("heading", { level: 1, name: "Hats" }),
    ).toBeInTheDocument();
    expect(names()).toEqual(["Red Hat"]);

    // A modified click is left to the browser (a new tab), so the page doesn't change.
    const leftToBrowser = vi.fn((e: Event) => {
      expect(e.defaultPrevented).toBe(false);
      e.preventDefault(); // jsdom can't open tabs
    });
    document.addEventListener("click", leftToBrowser);
    const before = window.location.search;
    fireEvent.click(within(nav).getByRole("link", { name: /Tops/ }), {
      ctrlKey: true,
    });
    document.removeEventListener("click", leftToBrowser);
    expect(leftToBrowser).toHaveBeenCalledTimes(1);
    expect(window.location.search).toBe(before);
  });

  it("reads the browse state from the URL and follows back and forward", async () => {
    window.history.replaceState(
      null,
      "",
      `/${SLUG}/shop?category=Tops&view=list&sort=low`,
    );
    await mount(
      <StoreCollection slug={SLUG} products={items} categories={categories} />,
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Tops" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "List view" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("combobox", { name: "Sort" })).toHaveValue("low");

    window.history.replaceState(null, "", `/${SLUG}/shop?q=mug`);
    await act(async () => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(
      screen.getByRole("searchbox", { name: "Search products" }),
    ).toHaveValue("mug");
    expect(names()).toEqual(["Clay Mug"]);
  });

  it("searches, sorts and switches between grid and list", async () => {
    await mount(
      <StoreCollection slug={SLUG} products={items} categories={categories} />,
    );
    const search = screen.getByRole("searchbox", { name: "Search products" });
    await act(async () => {
      fireEvent.change(search, { target: { value: "red" } });
    });
    expect(window.location.search).toBe("?q=red");
    expect(names()).toEqual(["Red Hat"]);
    await act(async () => {
      fireEvent.submit(search.closest("form")!);
    });
    expect(names()).toEqual(["Red Hat"]);
    await click(screen.getByRole("button", { name: "Clear search" }));
    expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();
    expect(names()).toHaveLength(3);

    await act(async () => {
      fireEvent.change(screen.getByRole("combobox", { name: "Sort" }), {
        target: { value: "low" },
      });
    });
    expect(names()).toEqual(["Tee", "Clay Mug", "Red Hat"]);
    await act(async () => {
      fireEvent.change(screen.getByRole("combobox", { name: "Sort" }), {
        target: { value: "high" },
      });
    });
    expect(names()).toEqual(["Red Hat", "Clay Mug", "Tee"]);
    expect(window.location.search).toBe("?sort=high");

    await click(screen.getByRole("button", { name: "List view" }));
    expect(screen.getByRole("button", { name: "List view" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(window.location.search).toBe("?sort=high&view=list");
    await click(screen.getByRole("button", { name: "Grid view" }));
    expect(window.location.search).toBe("?sort=high");
  });

  it("filters by stock, size and price, and clears back to everything", async () => {
    await mount(
      <StoreCollection slug={SLUG} products={items} categories={categories} />,
    );
    const rail = screen.getByRole("complementary", { name: "Filters" });

    await click(within(rail).getByRole("checkbox", { name: "Sold out" }));
    expect(names()).toEqual(["Clay Mug"]);
    expect(
      screen.getByRole("button", { name: /^Filter · 1$/ }),
    ).toBeInTheDocument();
    await click(within(rail).getByRole("checkbox", { name: "Sold out" }));
    await click(within(rail).getByRole("checkbox", { name: "In stock" }));
    expect(names()).toEqual(["Red Hat", "Tee"]);
    await click(within(rail).getByRole("checkbox", { name: "In stock" }));

    const sizeM = within(rail).getByRole("button", { name: "Size M" });
    await click(sizeM);
    expect(sizeM).toHaveAttribute("aria-pressed", "true");
    expect(window.location.search).toBe("?size=M");
    expect(names()).toEqual(["Tee"]);
    await click(sizeM);

    const price = within(rail).getByRole("slider", { name: "Maximum price" });
    expect(price).toHaveValue("25000");
    await act(async () => {
      fireEvent.change(price, { target: { value: "10000" } });
    });
    expect(window.location.search).toBe("?max=10000");
    expect(names()).toEqual(["Clay Mug", "Tee"]);
    // Sliding all the way up means no price limit.
    await act(async () => {
      fireEvent.change(price, { target: { value: "25000" } });
    });
    expect(window.location.search).toBe("");

    await act(async () => {
      fireEvent.change(
        screen.getByRole("searchbox", { name: "Search products" }),
        { target: { value: "nothing like this" } },
      );
    });
    expect(screen.getByText("Nothing matches")).toBeInTheDocument();
    await click(screen.getByRole("button", { name: "Clear filters" }));
    expect(names()).toHaveLength(3);
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
  });

  it("opens the filter drawer and closes it with Escape, the scrim, Close and Show", async () => {
    await mount(
      <StoreCollection slug={SLUG} products={items} categories={categories} />,
    );
    const toggle = screen.getByRole("button", { name: "Filter" });
    await click(toggle);
    const drawer = screen.getByRole("dialog", { name: "Filters" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(within(drawer).getByRole("button", { name: "Close" })).toHaveFocus();
    await click(within(drawer).getByRole("checkbox", { name: "Sold out" }));
    expect(
      within(drawer).getByRole("button", { name: "Show 1 result" }),
    ).toBeInTheDocument();
    await act(async () => {
      fireEvent.keyDown(window, { key: "Escape" });
    });
    expect(screen.queryByRole("dialog")).toBeNull();

    await click(toggle);
    await click(screen.getByRole("button", { name: "Close filters" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(toggle).toHaveFocus();
    await click(toggle);
    await click(
      within(screen.getByRole("dialog")).getByRole("button", { name: "Close" }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    await click(toggle);
    await click(screen.getByRole("button", { name: "Show 1 result" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("has no category row for one category, and says when new pieces are coming", async () => {
    await mount(
      <StoreCollection slug={SLUG} products={[]} categories={["Hats"]} />,
    );
    expect(
      screen.queryByRole("navigation", { name: "Shop categories" }),
    ).toBeNull();
    expect(screen.getByText("New pieces are on the way")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("0 results");
    expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
  });
});

describe("checkout helpers", () => {
  it("joins the delivery address, leaving out empty parts", () => {
    expect(
      joinAddress({
        street: " 12 Fox St ",
        city: "Johannesburg",
        code: "2001",
        province: "",
      }),
    ).toBe("12 Fox St, Johannesburg, 2001");
  });

  it("shows the server's general message unless every problem sits beside a field", () => {
    expect(showGeneralError(undefined)).toBe(true);
    expect(showGeneralError({})).toBe(true);
    expect(showGeneralError({ email: "x", address: "y" })).toBe(false);
    expect(showGeneralError({ email: "x", lines: "y" })).toBe(true);
  });
});

describe("CheckoutForm", () => {
  const KEY = `kgosi-cart:${SLUG}`;
  const withCart = (
    action: (s: CheckoutState, f: FormData) => Promise<CheckoutState>,
    isDemo = true,
  ) => (
    <StoreCartProvider slug={SLUG} products={products} deliveryCents={4000}>
      <CheckoutForm slug={SLUG} isDemo={isDemo} action={action} />
    </StoreCartProvider>
  );
  const type = async (label: RegExp, value: string) => {
    await act(async () => {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    });
  };
  const press = async (name: string | RegExp) =>
    click(screen.getByRole("button", { name }));

  async function toPayment() {
    await type(/^Email/, "buyer@example.test");
    await press(/Continue to delivery/);
    await type(/^Full name/, "Thabo Buyer");
    await type(/^Street address/, "12 Fox Street");
    await type(/^City/, "Johannesburg");
    await type(/^Postal code/, "2001");
    await press(/Continue to payment/);
  }

  it("says there is nothing to check out with an empty bag", async () => {
    await mount(withCart(vi.fn()));
    expect(
      screen.getByRole("heading", { level: 1, name: "Nothing to check out" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Back to the collection/ }),
    ).toHaveAttribute("href", `/${SLUG}/shop`);
  });

  it("checks each step before moving on, and lets the shopper go back to edit", async () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify([{ productId: "p3", size: "M", qty: 2 }]),
    );
    await mount(withCart(vi.fn(), false));
    expect(
      screen.getByRole("heading", { level: 1, name: "Checkout" }),
    ).toBeInTheDocument();
    const summary = screen.getByRole("complementary", {
      name: "Order summary",
    });
    expect(summary).toHaveTextContent("Size M");
    expect(summary).toHaveTextContent("R140"); // 2 × R50 + R40 delivery
    expect(
      within(summary).getByRole("link", { name: "Change bag" }),
    ).toHaveAttribute("href", `/${SLUG}/cart`);

    await press(/Continue to delivery/);
    expect(screen.getByText("Required")).toBeInTheDocument();
    await type(/^Email/, "not-an-email");
    await type(/^Phone/, "082 abc");
    await press(/Continue to delivery/);
    expect(screen.getByText("Enter a valid email")).toBeInTheDocument();
    expect(
      screen.getByText("Use only numbers, spaces and + ( ) -"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText(/^Email/)).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    await type(/^Email/, "buyer@example.test");
    await type(/^Phone/, "+27 82 000 0000");
    await press(/Continue to delivery/);

    await press(/Continue to payment/);
    expect(screen.getAllByText("Required")).toHaveLength(4);
    await type(/^Full name/, "Thabo Buyer");
    await type(/^Street address/, "x".repeat(450));
    await type(/^City/, "y".repeat(80));
    await type(/^Postal code/, "2001");
    await type(/^Province/, "z".repeat(40));
    await press(/Continue to payment/);
    expect(screen.getByText("The address is too long")).toBeInTheDocument();
    await type(/^Street address/, "12 Fox Street");
    await type(/^City/, "Johannesburg");
    await press(/Continue to payment/);

    // Live store: no test-mode line.
    expect(
      screen.getByText(/card details never reach this store/),
    ).not.toHaveTextContent("demo store");
    expect(
      screen.getByRole("button", { name: /Pay R140/ }),
    ).toBeInTheDocument();

    await press("Edit contact");
    expect(screen.getByLabelText(/^Email/)).toHaveValue("buyer@example.test");
    await press(/Continue to delivery/);
    await press(/Continue to payment/);
    await press("Edit delivery address");
    expect(screen.getByLabelText(/^Full name/)).toHaveValue("Thabo Buyer");
  });

  it("sends only ids, sizes and quantities, and shows the server's answers in the right step", async () => {
    window.localStorage.setItem(
      KEY,
      JSON.stringify([
        { productId: "p3", size: "M", qty: 1 },
        { productId: "p1", qty: 1 },
      ]),
    );
    let resolve!: (s: CheckoutState) => void;
    const answers: CheckoutState[] = [
      {
        error: "Check the details.",
        fieldErrors: {
          email: "That email can't take orders",
          address: "We can't deliver there",
        },
      },
      {
        error: "Check the address.",
        fieldErrors: { address: "We can't deliver there" },
      },
      {
        error: "Something in your bag changed.",
        fieldErrors: { lines: "Tee in size M is sold out" },
      },
    ];
    const action = vi.fn(
      (_s: CheckoutState, _f: FormData) =>
        new Promise<CheckoutState>((r) => {
          resolve = r;
        }),
    );
    await mount(withCart(action));
    await toPayment();
    expect(
      screen.getByText(
        /This is a demo store: PayFast's test mode, nothing is charged./,
      ),
    ).toBeInTheDocument();

    await press(/Pay R340/);
    expect(
      screen.getByRole("button", { name: "Placing your order…" }),
    ).toBeDisabled();
    const sent = action.mock.calls[0][1];
    expect(Object.fromEntries(sent.entries())).toEqual({
      name: "Thabo Buyer",
      email: "buyer@example.test",
      phone: "",
      address: "12 Fox Street, Johannesburg, 2001",
      lines: JSON.stringify([
        { productId: "p3", size: "M", qty: 1 },
        { productId: "p1", size: "", qty: 1 },
      ]),
    });
    // Field problems send the shopper back to the first step that has one.
    await act(async () => {
      resolve(answers[0]);
    });
    expect(screen.getByLabelText(/^Email/)).toBeInTheDocument();
    expect(
      screen.getByText("That email can't take orders"),
    ).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    await type(/^Email/, "buyer@example.test");
    await press(/Continue to delivery/);
    await press(/Continue to payment/);

    // An address problem sits beside the street.
    await press(/Pay R340/);
    await act(async () => {
      resolve(answers[1]);
    });
    expect(screen.getByLabelText(/^Street address/)).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(screen.getByText("We can't deliver there")).toBeInTheDocument();
    await press(/Continue to payment/);

    await press(/Pay R340/);
    await act(async () => {
      resolve(answers[2]);
    });
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Something in your bag changed.",
    );
    expect(screen.getByRole("button", { name: /Pay R340/ })).toBeEnabled();
  });
});
