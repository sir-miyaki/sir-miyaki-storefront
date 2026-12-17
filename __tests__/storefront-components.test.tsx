// Storefront client pieces in detail: share links, the order summary and panel,
// the once-only PayFast auto-submit, the break page, the store's cart (served
// through the original shop's cart context), its chrome (original Header,
// AnnouncementBar, Footer, CartDrawer) and the store home. No database:
// products are plain objects.
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({
    push: nav.push,
    refresh: vi.fn(),
    back: vi.fn(),
    replace: vi.fn(),
  }),
  usePathname: () => "/",
}));

import { ShareButtons } from "@/components/storefront/ShareButtons";
import { OrderSummary } from "@/components/storefront/OrderSummary";
import { OrderLines } from "@/components/storefront/OrderLines";
import { OrderPanel } from "@/components/storefront/OrderPanel";
import { AutoSubmit } from "@/components/storefront/AutoSubmit";
import { OnHold } from "@/components/storefront/OnHold";
import { StoreCartProvider } from "@/components/storefront/StoreCartProvider";
import {
  StoreShell,
  storeFooterColumns,
  storeNav,
  storeSearchHref,
  type StoreContact,
} from "@/components/storefront/StoreShell";
import { StoreHome, splitAbout } from "@/components/storefront/StoreHome";
import { StorePdp } from "@/components/storefront/StorePdp";
import { useCart } from "@/app/cart/CartProvider";
import { CartPageView } from "@/app/cart/CartPageView";
import { CartDrawer } from "@/app/cart/CartDrawer";
import {
  addToCart,
  cartCount,
  readCart,
  setCartQty,
  writeCart,
  MAX_QTY,
} from "@/lib/shop/cart";
import { toSMProduct, type ViewProduct } from "@/lib/shop/view";

const SLUG = "comp-shop";
const KEY = `kgosi-cart:${SLUG}`;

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
    slug: "red hat",
    name: "Red Hat",
    priceCents: 25000,
    stock: 3,
    category: "Hats",
  }),
  product({
    id: "p2",
    slug: "mug",
    name: "Mug",
    priceCents: 10000,
    compareAtCents: 12000,
    stock: 0,
    category: "Kitchen",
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

const contact: StoreContact = {
  email: null,
  whatsapp: null,
  instagram: null,
  facebook: null,
};

const putCart = (lines: unknown) =>
  window.localStorage.setItem(KEY, JSON.stringify(lines));
const storedCart = () => JSON.parse(window.localStorage.getItem(KEY) ?? "[]");

async function mount(node: ReactNode) {
  let out!: ReturnType<typeof render>;
  await act(async () => {
    out = render(<>{node}</>);
  });
  return out;
}

const inCart = (node: ReactNode, deliveryCents = 4000) => (
  <StoreCartProvider
    slug={SLUG}
    products={products}
    deliveryCents={deliveryCents}
  >
    {node}
  </StoreCartProvider>
);

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.restoreAllMocks();
  nav.push.mockClear();
});

describe("ShareButtons", () => {
  const url = "https://kgosi.example/shop/p/red%20hat";

  it("links to WhatsApp and Facebook with the encoded address, and to the owner's WhatsApp", () => {
    render(
      <ShareButtons url={url} title="Red & Gold Hat" askNumber="27821234567" />,
    );
    const wa = screen.getByRole("link", { name: "WhatsApp" });
    expect(wa).toHaveAttribute(
      "href",
      `https://wa.me/?text=${encodeURIComponent(`Red & Gold Hat ${url}`)}`,
    );
    expect(wa).toHaveAttribute("target", "_blank");
    expect(wa).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getByRole("link", { name: "Facebook" })).toHaveAttribute(
      "href",
      `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
    );
    expect(
      screen.getByRole("link", { name: "Ask on WhatsApp" }),
    ).toHaveAttribute(
      "href",
      `https://wa.me/27821234567?text=${encodeURIComponent(`Hi, I have a question about Red & Gold Hat: ${url}`)}`,
    );
    // Instagram has no share link, so shoppers are told to copy it.
    expect(screen.getByRole("status")).toHaveTextContent(
      "For Instagram, copy the link",
    );
  });

  it("hides the ask link without a number", () => {
    render(<ShareButtons url={url} title="Hat" askNumber={null} />);
    expect(screen.queryByRole("link", { name: "Ask on WhatsApp" })).toBeNull();
  });

  it("copies the link, or shows it when copying isn't allowed", async () => {
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    try {
      render(<ShareButtons url={url} title="Hat" askNumber={null} />);
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /Copy link/ }));
      });
      expect(writeText).toHaveBeenCalledWith(url);
      expect(screen.getByRole("status")).toHaveTextContent("Link copied.");
      cleanup();

      writeText.mockRejectedValueOnce(new Error("denied"));
      render(<ShareButtons url={url} title="Hat" askNumber={null} />);
      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: /Copy link/ }));
      });
      expect(screen.getByRole("status")).toHaveTextContent(
        `Copy this link: ${url}`,
      );
    } finally {
      // jsdom has no clipboard of its own: put it back as it was.
      delete (navigator as { clipboard?: unknown }).clipboard;
    }
  });
});

describe("OrderSummary and OrderLines", () => {
  const order = {
    reference: "KG-ABCDEFGHJK",
    subtotalCents: 35000,
    deliveryCents: 4000,
    totalCents: 39000,
    lines: [
      { id: "l1", name: "Hat", size: "", unitCents: 12500, qty: 2 },
      { id: "l2", name: "Tee", size: "M", unitCents: 10000, qty: 1 },
    ],
  };

  it("lists lines with sizes and totals with paid delivery", () => {
    render(<OrderSummary order={order} />);
    const aside = screen.getByRole("complementary", { name: "Order summary" });
    expect(aside).toHaveTextContent("Order KG-ABCDEFGHJK");
    expect(aside).toHaveTextContent("Order — 3 items");
    expect(screen.getByText("Hat × 2")).toBeInTheDocument();
    expect(screen.getByText("Size M")).toBeInTheDocument();
    // Only one line has a size.
    expect(screen.getAllByText(/^Size /)).toHaveLength(1);
    expect(screen.getByText("R250")).toBeInTheDocument();
    expect(screen.getByText("R40")).toBeInTheDocument();
    expect(screen.getByText("R390")).toBeInTheDocument();
  });

  it("says Free when there is no delivery fee", () => {
    render(
      <OrderSummary
        order={{ ...order, deliveryCents: 0, totalCents: 35000 }}
      />,
    );
    expect(screen.getByText("Free")).toBeInTheDocument();
  });

  it("shows photos with a quantity badge when the lines have them", () => {
    const { container } = render(
      <OrderLines
        items={[
          {
            key: "a",
            name: "Hat",
            size: "",
            qty: 1,
            unitCents: 100,
            image: "https://img.example.test/a.jpg",
          },
          {
            key: "b",
            name: "Mug",
            size: "",
            qty: 2,
            unitCents: 100,
            image: null,
          },
        ]}
        subtotalCents={300}
        deliveryCents={0}
        totalCents={300}
      />,
    );
    expect(screen.getByText("Order — 3 items")).toBeInTheDocument();
    expect(container.querySelectorAll("img")).toHaveLength(1);
    expect(screen.getByText("Hat")).toBeInTheDocument();
    expect(screen.getByText("2")).toBeInTheDocument();
    expect(screen.queryByText("Mug × 2")).toBeNull();
    cleanup();
    render(
      <OrderLines
        items={[{ key: "a", name: "Hat", size: "", qty: 1, unitCents: 100 }]}
        subtotalCents={100}
        deliveryCents={0}
        totalCents={100}
      />,
    );
    expect(screen.getByText("Order — 1 item")).toBeInTheDocument();
  });
});

describe("OrderPanel", () => {
  it("shows the ring, heading, text, actions and summary", () => {
    render(
      <OrderPanel
        icon="check"
        kicker="Order KG-1"
        title="Thank you."
        actions={<a href="https://example.com/next">Next</a>}
        summary={<p>sum</p>}
      >
        All done.
      </OrderPanel>,
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Thank you." }),
    ).toBeInTheDocument();
    expect(screen.getByText("All done.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Next" })).toBeInTheDocument();
    expect(screen.getByText("sum")).toBeInTheDocument();
    expect(screen.getByText("check")).toBeInTheDocument();
  });

  it("can leave out the ring, the actions and the summary", () => {
    const { container } = render(
      <OrderPanel icon={null} kicker="Order KG-1" title="Cancelled" />,
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Cancelled" }),
    ).toBeInTheDocument();
    expect(container.querySelector(".material-symbols-outlined")).toBeNull();
  });
});

describe("AutoSubmit", () => {
  it("submits the form once per order, even across page visits", () => {
    const submit = vi
      .spyOn(HTMLFormElement.prototype, "submit")
      .mockImplementation(() => {});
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
    const submit = vi
      .spyOn(HTMLFormElement.prototype, "submit")
      .mockImplementation(() => {});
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
    expect(
      screen.getByRole("heading", { name: "This store is taking a break" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(
        "Bakery isn't taking orders right now. Please check back soon.",
      ),
    ).toBeInTheDocument();
  });
});

describe("browser cart", () => {
  it("adds, caps, changes and removes lines per product and size", () => {
    addToCart(SLUG, "p1", "", 2);
    addToCart(SLUG, "p1", "", 5, 3);
    addToCart(SLUG, "p3", "M", 30);
    expect(readCart(SLUG)).toEqual([
      { productId: "p1", size: "", qty: 3 },
      { productId: "p3", size: "M", qty: MAX_QTY },
    ]);
    setCartQty(SLUG, "p3", "M", 2.7);
    setCartQty(SLUG, "p1", "", 9, 4);
    expect(readCart(SLUG)).toEqual([
      { productId: "p1", size: "", qty: 4 },
      { productId: "p3", size: "M", qty: 2 },
    ]);
    expect(cartCount(readCart(SLUG))).toBe(6);
    setCartQty(SLUG, "p1", "", 0);
    setCartQty(SLUG, "p3", "M", -1);
    expect(readCart(SLUG)).toEqual([]);
    expect(window.localStorage.getItem(KEY)).toBeNull();
  });

  it("survives a broken or blocked store", () => {
    window.localStorage.setItem(KEY, "{not json");
    expect(readCart(SLUG)).toEqual([]);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    expect(() =>
      writeCart(SLUG, [{ productId: "p1", size: "", qty: 1 }]),
    ).not.toThrow();
  });
});

describe("StoreCartProvider", () => {
  function Probe() {
    const { cart, count, error, add, setQty, remove, meta, loading } =
      useCart();
    return (
      <div>
        <p data-testid="state">
          {JSON.stringify({
            lines: cart.lines.map((l) => [l.id, l.qty]),
            total: cart.total,
            count,
            error,
            loading,
          })}
        </p>
        <p data-testid="max">
          {[
            meta?.maxQtyFor?.("p1|"),
            meta?.maxQtyFor?.("p3|M"),
            meta?.maxQtyFor?.("p3|S"),
            meta?.maxQtyFor?.("nope"),
          ].join(",")}
        </p>
        <button onClick={() => add({ productId: "p1", size: "", qty: 2 })}>
          add hat
        </button>
        <button onClick={() => add({ productId: "p2", size: "" })}>
          add mug
        </button>
        <button onClick={() => add({ productId: "p3", size: "S" })}>
          add small tee
        </button>
        <button onClick={() => add({ productId: "p3", size: "M", qty: 9 })}>
          add tees
        </button>
        <button onClick={() => setQty("p1|", 10)}>lots of hats</button>
        <button onClick={() => setQty("p3", 1)}>bare id</button>
        <button onClick={() => remove("p3|M")}>remove tee</button>
      </div>
    );
  }
  const state = () => JSON.parse(screen.getByTestId("state").textContent!);
  const press = async (name: string) => {
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name }));
    });
  };

  it("prices the browser cart from the store's products, within each size's stock", async () => {
    await mount(inCart(<Probe />));
    expect(state()).toMatchObject({
      lines: [],
      total: 0,
      count: 0,
      loading: false,
    });
    expect(screen.getByTestId("max")).toHaveTextContent("3,6,1,1");

    await press("add hat");
    await press("add tees");
    expect(state()).toMatchObject({
      lines: [
        ["p1|", 2],
        ["p3|M", 6],
      ],
      count: 8,
      total: 2 * 25000 + 6 * 5000 + 4000,
    });

    // Sold out: nothing is added and the shopper is told.
    await press("add mug");
    expect(state().error).toBe("That one is sold out.");
    await press("add small tee");
    expect(state().error).toBe("That one is sold out.");

    await press("lots of hats");
    expect(state().lines[0]).toEqual(["p1|", 3]);
    expect(state().error).toBeNull();
    // A line id without a size is the product's own line; there is none for the tee.
    await press("bare id");
    await press("remove tee");
    expect(storedCart()).toEqual([{ productId: "p1", size: "", qty: 3 }]);
  });

  it("feeds the original cart page: cents, the store's links and sizes", async () => {
    putCart([
      { productId: "p1", qty: 1 },
      { productId: "p3", size: "M", qty: 2 },
      { productId: "gone", qty: 1 },
    ]);
    await mount(inCart(<CartPageView withDrawer={false} />));
    expect(
      screen.getByRole("heading", { level: 1, name: "Your bag" }),
    ).toBeInTheDocument();
    expect(screen.getAllByText("R350").length).toBeGreaterThan(0); // R250 + 2 × R50
    expect(screen.getAllByText("R390").length).toBeGreaterThan(0); // with R40 delivery
    expect(screen.getAllByText(/Size M/).length).toBeGreaterThan(0);
    expect(screen.queryByText(/free shipping/i)).toBeNull();
    fireEvent.click(screen.getAllByRole("button", { name: /Checkout/i })[0]);
    expect(nav.push).toHaveBeenCalledWith(`/${SLUG}/checkout`);
  });
});

describe("StoreShell", () => {
  it("builds the header links from the store's categories", () => {
    expect(storeNav("s", ["Hats"])).toEqual([
      { label: "Shop", href: "/s/shop" },
    ]);
    expect(storeNav("s", ["Hats", "Tops & Tees", "Mugs", "Socks"])).toEqual([
      { label: "Shop", href: "/s/shop" },
      { label: "Hats", href: "/s/shop?category=Hats" },
      { label: "Tops & Tees", href: "/s/shop?category=Tops%20%26%20Tees" },
      { label: "Mugs", href: "/s/shop?category=Mugs" },
    ]);
  });

  it("builds the footer from the store's pages and contact links", () => {
    const full = {
      email: "hi@example.test",
      whatsapp: "27821234567",
      instagram: "https://www.instagram.com/s",
      facebook: "https://www.facebook.com/s",
    };
    // The original footer's Shop / Help / Brand columns, with only links
    // that work inside this store.
    expect(storeFooterColumns("s", full, { hasAbout: true })).toEqual([
      {
        heading: "Shop",
        items: [
          { label: "Shop all", href: "/s/shop" },
          { label: "Wishlist", href: "/s/wishlist" },
          { label: "Cart", href: "/s/cart" },
        ],
      },
      {
        heading: "Help",
        items: [
          { label: "Shipping & returns", href: "/s/shipping" },
          { label: "Contact", href: "mailto:hi@example.test" },
          { label: "WhatsApp", href: "https://wa.me/27821234567" },
        ],
      },
      {
        heading: "Brand",
        items: [
          { label: "About", href: "/s#about" },
          { label: "Instagram", href: "https://www.instagram.com/s" },
          { label: "Facebook", href: "https://www.facebook.com/s" },
        ],
      },
    ]);
    // No contact email: no Shipping & returns page to link to; no about band: no About.
    expect(storeFooterColumns("s", { ...full, email: null })[1]).toEqual({
      heading: "Help",
      items: [{ label: "WhatsApp", href: "https://wa.me/27821234567" }],
    });
    expect(storeFooterColumns("s", full)[2].items.map((i) => i.label)).toEqual(["Instagram", "Facebook"]);
    // Nothing but the shop's own pages, and empty columns are left out.
    expect(storeFooterColumns("s", contact).map((c) => c.heading)).toEqual(["Shop"]);
    // A store on hold links to none of its pages, only its contact links.
    expect(storeFooterColumns("s", contact, { open: false })).toEqual([]);
    expect(storeFooterColumns("s", full, { open: false, hasAbout: true })).toEqual([
      {
        heading: "Help",
        items: [
          { label: "Contact", href: "mailto:hi@example.test" },
          { label: "WhatsApp", href: "https://wa.me/27821234567" },
        ],
      },
      {
        heading: "Brand",
        items: [
          { label: "Instagram", href: "https://www.instagram.com/s" },
          { label: "Facebook", href: "https://www.facebook.com/s" },
        ],
      },
    ]);
  });

  it("links the header's search icon to the store's own search box", () => {
    expect(storeSearchHref("s")).toBe("/s/shop#search");
  });

  it("shows the store's logo once in the mark's slot, its colours, and a cart that opens the bag", async () => {
    putCart([{ productId: "p1", qty: 2 }]);
    const { container } = await mount(
      inCart(
        <StoreShell
          slug={SLUG}
          name="Comp Shop"
          logo="https://img.example.test/logo.png"
          announcement="Free delivery"
          categories={["Hats", "Tops"]}
          contact={{ ...contact, email: "hi@example.test" }}
          brand={
            {
              "--primary": "#123456",
              "--bg-page": "#FFFFFF",
            } as React.CSSProperties
          }
        >
          <main>inside</main>
        </StoreShell>,
      ),
    );
    expect(screen.getByText("Free delivery")).toBeInTheDocument();
    const logos = screen.getAllByRole("img", { name: "Comp Shop" });
    expect(logos).toHaveLength(1);
    expect(logos[0]).toHaveAttribute(
      "src",
      "https://img.example.test/logo.png",
    );
    expect(logos[0]).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(
      screen.getByRole("link", { name: "Comp Shop home" }),
    ).toHaveAttribute("href", `/${SLUG}`);
    expect(screen.getByRole("link", { name: "Hats" })).toHaveAttribute(
      "href",
      `/${SLUG}/shop?category=Hats`,
    );
    const wrapper = container.firstElementChild as HTMLElement;
    expect(wrapper.style.getPropertyValue("--primary")).toBe("#123456");
    expect(wrapper.style.background).toBe("var(--bg-page)");
    // The badge counts what is in the bag; the button opens the drawer.
    const cart = screen.getByRole("button", { name: "Cart" });
    expect(cart).toHaveTextContent("2");
    await act(async () => {
      fireEvent.click(cart);
    });
    expect(
      screen.getByRole("dialog", { name: "Your bag" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Contact" }),
    ).toHaveAttribute("href", "mailto:hi@example.test");
    expect(
      screen.getByRole("link", { name: "Shipping & returns" }),
    ).toHaveAttribute("href", `/${SLUG}/shipping`);
    // The header's search and wishlist icons, and no account icon (shoppers
    // have no accounts).
    const header = screen.getByRole("banner");
    expect(within(header).getByRole("link", { name: "Search" })).toHaveAttribute(
      "href",
      `/${SLUG}/shop#search`,
    );
    expect(within(header).getByRole("link", { name: "Wishlist" })).toHaveAttribute(
      "href",
      `/${SLUG}/wishlist`,
    );
    expect(screen.queryByRole("link", { name: "Account" })).toBeNull();
    // Kgosi's legal links, in the original footer's order.
    for (const [name, href] of [
      ["POPIA", "/privacy#popia"],
      ["Terms", "/terms"],
      ["Privacy", "/privacy"],
    ]) {
      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
    }
    // The original app shell keeps the footer at the bottom of a short page.
    const shell = container.firstElementChild as HTMLElement;
    expect(shell).toHaveClass("sm-app");
    expect(shell.querySelector(":scope > .sm-app__main")).toHaveTextContent("inside");
    expect(
      screen.getByText(new RegExp(`© ${new Date().getFullYear()} Comp Shop`)),
    ).toBeInTheDocument();
  });

  it("shows the name when there is no logo, and no cart or links on a break", async () => {
    const { container } = await mount(
      inCart(
        <StoreShell
          slug={SLUG}
          name="Comp Shop"
          logo={null}
          announcement="Free delivery"
          categories={[]}
          contact={contact}
          showCart={false}
        >
          <OnHold name="Comp Shop" />
        </StoreShell>,
      ),
    );
    expect(
      screen.getByRole("link", { name: "Comp Shop home" }),
    ).toHaveTextContent("Comp Shop");
    expect(screen.queryByRole("img", { name: "Comp Shop" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Cart" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Shop" })).toBeNull();
    for (const name of ["Search", "Wishlist", "Account", "Shop all"]) {
      expect(screen.queryByRole("link", { name })).toBeNull();
    }
    expect(screen.getByRole("link", { name: "Privacy" })).toHaveAttribute("href", "/privacy");
    expect(
      (container.firstElementChild as HTMLElement).getAttribute("style"),
    ).toBeNull();
  });
});

describe("StoreHome", () => {
  it("splits the about text into the hero's line and the about band", () => {
    expect(splitAbout("")).toEqual({ lead: "", rest: "" });
    expect(splitAbout(" First line. \n\n Second.\nThird. ")).toEqual({
      lead: "First line.",
      rest: "Second. Third.",
    });
  });

  it("composes the original home: hero with the store photo, the about band and the grid", async () => {
    const items = products.map(toSMProduct);
    await mount(
      inCart(
        <StoreHome
          slug={SLUG}
          name="Comp Shop"
          joinAction={async () => ({ done: true })}
          kind="Streetwear"
          tagline="Made in Soweto"
          about={"We cut and sew.\nEvery piece is numbered."}
          heroImage="https://img.example.test/hero.jpg"
          products={items}
          categories={[
            { value: "all", label: "All" },
            { value: "Hats", label: "Hats" },
          ]}
        />,
      ),
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Made in Soweto" }),
    ).toBeInTheDocument();
    expect(screen.getByText("We cut and sew.")).toBeInTheDocument();
    expect(document.getElementById("about")).toHaveTextContent(
      "Every piece is numbered.",
    );
    expect(
      document.querySelector('img[src="https://img.example.test/hero.jpg"]'),
    ).not.toBeNull();
    expect(screen.getByText("Index — 3 pieces")).toBeInTheDocument();
    const links = [...document.querySelectorAll("a")].map((a) =>
      a.getAttribute("href"),
    );
    expect(links).toContain(`/${SLUG}/p/red%20hat`);
  });

  it("keeps an empty about anchor and the original hero photo when the store has none", async () => {
    await mount(
      inCart(
        <StoreHome
          slug={SLUG}
          name="Comp Shop"
          joinAction={async () => ({ done: true })}
          kind="Bakery"
          tagline=""
          about="Only one line."
          heroImage={null}
          products={[]}
          categories={[{ value: "all", label: "All" }]}
        />,
      ),
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "The collection" }),
    ).toBeInTheDocument();
    expect(document.getElementById("about")).toBeEmptyDOMElement();
    expect(
      screen.getAllByText(/New pieces are on the way/).length,
    ).toBeGreaterThan(0);
  });
});

describe("StorePdp", () => {
  it("caps the quantity at the picked size's stock and adds that many", async () => {
    const tee = toSMProduct(products[2]);
    await mount(
      inCart(
        <>
          <StorePdp
            slug={SLUG}
            product={tee}
            images={["https://img.example.test/a.jpg"]}
            sizes={products[2].sizes}
            stock={6}
            description="Soft cotton."
            accordions={[{ h: "Delivery", b: "Delivery is free." }]}
            related={[toSMProduct(products[0])]}
            shareUrl="https://shop.example.test/comp-shop/p/tee"
            askNumber={null}
          />
          <CartDrawer />
        </>,
      ),
    );
    expect(screen.getByText("Soft cotton.")).toBeInTheDocument();
    expect(screen.getByText("You may also like")).toBeInTheDocument();
    const relatedLink = [...document.querySelectorAll("a")].find(
      (a) => a.getAttribute("href") === `/${SLUG}/p/red%20hat`,
    );
    expect(relatedLink).toBeTruthy();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "M" }));
    });
    const more = screen.getByRole("button", { name: /increase|more|\+/i });
    for (let i = 0; i < 8; i++) {
      await act(async () => {
        fireEvent.click(more);
      });
    }
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Add to bag/i }));
    });
    expect(storedCart()).toEqual([{ productId: "p3", size: "M", qty: 6 }]);
    expect(
      screen.getByRole("dialog", { name: "Your bag" }),
    ).toBeInTheDocument();
  });

  it("caps a product without sizes at its stock", async () => {
    await mount(
      inCart(
        <StorePdp
          slug={SLUG}
          product={toSMProduct(products[0])}
          images={["https://img.example.test/a.jpg"]}
          sizes={null}
          stock={3}
          description=""
          accordions={[]}
          related={[]}
          shareUrl="https://shop.example.test/comp-shop/p/red%20hat"
          askNumber="27821234567"
        />,
      ),
    );
    const more = screen.getByRole("button", { name: /increase|more|\+/i });
    for (let i = 0; i < 5; i++) {
      await act(async () => {
        fireEvent.click(more);
      });
    }
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Add to bag/i }));
    });
    expect(storedCart()).toEqual([{ productId: "p1", size: "", qty: 3 }]);
    expect(
      screen.getByRole("link", { name: "Ask on WhatsApp" }),
    ).toBeInTheDocument();
  });
});
