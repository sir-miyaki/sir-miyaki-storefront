// A store's chrome beyond the cart (the header's search and wishlist, the
// per-store wishlist kept in the browser, the Wishlist and Shipping & returns
// pages) and Kgosi's own privacy notice and terms, which every footer and the
// cookie banner link to. No database: the store loader is replaced with plain
// objects.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { act, cleanup, fireEvent, render, renderHook, screen, within } from "@testing-library/react";

const nav = vi.hoisted(() => ({ push: vi.fn(), pathname: "/" }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: nav.push, refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => nav.pathname,
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
}));

const db = vi.hoisted(() => ({
  store: null as null | Record<string, unknown>,
  products: [] as unknown[],
}));
vi.mock("@/lib/shop/store", () => ({
  loadStore: async (slug: string) => (db.store && db.store.slug === slug ? db.store : null),
  activeProducts: async () => db.products,
}));

import {
  MAX_WISHLIST,
  WISHLIST_EVENT,
  pruneWishlist,
  readWishlist,
  removeFromWishlist,
  sanitizeWishlist,
  wishlistKey,
  writeWishlist,
} from "@/lib/shop/wishlist";
import { useStoreWishlist } from "@/components/storefront/useStoreWishlist";
import { StoreWishlist } from "@/components/storefront/StoreWishlist";
import { StoreShell } from "@/components/storefront/StoreShell";
import { StoreCartProvider } from "@/components/storefront/StoreCartProvider";
import { SEARCH_INPUT_ID } from "@/lib/shop/browse";
import { toSMProduct, type ViewProduct } from "@/lib/shop/view";
import { KGOSI_LEGAL, POPIA_ANCHOR, POPIA_HREF, PRIVACY_HREF, TERMS_HREF } from "@/lib/legal";
import StoreWishlistPage from "@/app/[store]/wishlist/page";
import StoreShippingPage from "@/app/[store]/shipping/page";
import ShippingGuard from "@/app/[store]/shipping/layout";
import WishlistLoading from "@/app/[store]/wishlist/loading";
import ShippingLoading from "@/app/[store]/shipping/loading";
import PrivacyPage from "@/app/privacy/page";
import TermsPage from "@/app/terms/page";
import PrivacyLoading from "@/app/privacy/loading";
import TermsLoading from "@/app/terms/loading";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import { CookieBanner } from "@/app/_components/CookieBanner";

const SLUG = "chrome-shop";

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
  product({ id: "p1", slug: "red-hat", name: "Red Hat", category: "Hats" }),
  product({ id: "p2", slug: "blue-tee", name: "Blue Tee", category: "Tops" }),
];

const save = (slug: string, ids: unknown) => window.localStorage.setItem(wishlistKey(slug), JSON.stringify(ids));
const saved = (slug: string) => JSON.parse(window.localStorage.getItem(wishlistKey(slug)) ?? "null");

async function mount(node: ReactNode) {
  let out!: ReturnType<typeof render>;
  await act(async () => {
    out = render(<>{node}</>);
  });
  return out;
}

beforeEach(() => {
  nav.pathname = "/";
  nav.push.mockReset();
  db.store = null;
  db.products = [];
});

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.restoreAllMocks();
});

describe("lib/shop/wishlist", () => {
  it("keeps one list per store, under a key scoped by the store's slug", () => {
    expect(wishlistKey("a-shop")).toBe("kgosi-wishlist:a-shop");
    save("a-shop", ["p1"]);
    expect(readWishlist("a-shop")).toEqual(["p1"]);
    expect(readWishlist("b-shop")).toEqual([]);
  });

  it("cleans whatever was stored: valid ids, each once, at most 100", () => {
    expect(sanitizeWishlist("p1")).toEqual([]);
    expect(sanitizeWishlist(null)).toEqual([]);
    expect(sanitizeWishlist(["p1", "p1", 3, "", "<script>", "x".repeat(41), "ok_id-2"])).toEqual(["p1", "ok_id-2"]);
    const many = Array.from({ length: MAX_WISHLIST + 20 }, (_, i) => `p${i}`);
    expect(sanitizeWishlist(many)).toHaveLength(MAX_WISHLIST);
  });

  it("reads a broken saved value as an empty list", () => {
    window.localStorage.setItem(wishlistKey(SLUG), "{not json");
    expect(readWishlist(SLUG)).toEqual([]);
    window.localStorage.setItem(wishlistKey(SLUG), JSON.stringify({ p1: true }));
    expect(readWishlist(SLUG)).toEqual([]);
  });

  it("writes a clean list, removes the key when empty and tells other components", () => {
    const heard: unknown[] = [];
    const listen = (e: Event) => heard.push((e as CustomEvent).detail);
    window.addEventListener(WISHLIST_EVENT, listen);
    writeWishlist(SLUG, ["p1", "p1", "bad id"]);
    expect(saved(SLUG)).toEqual(["p1"]);
    removeFromWishlist(SLUG, "p1");
    expect(window.localStorage.getItem(wishlistKey(SLUG))).toBeNull();
    window.removeEventListener(WISHLIST_EVENT, listen);
    expect(heard).toEqual([{ slug: SLUG }, { slug: SLUG }]);
  });

  it("still tells other components when storage is full or blocked", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    const listen = vi.fn();
    window.addEventListener(WISHLIST_EVENT, listen);
    expect(() => writeWishlist(SLUG, ["p1"])).not.toThrow();
    window.removeEventListener(WISHLIST_EVENT, listen);
    expect(listen).toHaveBeenCalledTimes(1);
  });

  it("drops products the store no longer lists, writing back only on a change", () => {
    save(SLUG, ["p1", "gone", "p2"]);
    const write = vi.spyOn(Storage.prototype, "setItem");
    expect(pruneWishlist(SLUG, new Set(["p1", "p2"]))).toEqual(["p1", "p2"]);
    expect(saved(SLUG)).toEqual(["p1", "p2"]);
    expect(write).toHaveBeenCalledTimes(1);
    expect(pruneWishlist(SLUG, new Set(["p1", "p2"]))).toEqual(["p1", "p2"]);
    expect(write).toHaveBeenCalledTimes(1);
  });

  it("does nothing on the server", () => {
    const realWindow = globalThis.window;
    vi.stubGlobal("window", undefined);
    try {
      expect(readWishlist(SLUG)).toEqual([]);
      expect(() => writeWishlist(SLUG, ["p1"])).not.toThrow();
    } finally {
      vi.stubGlobal("window", realWindow);
      vi.unstubAllGlobals();
    }
  });
});

describe("useStoreWishlist", () => {
  it("reads the saved list after mount and follows changes from this tab", () => {
    save(SLUG, ["p1"]);
    const { result } = renderHook(() => useStoreWishlist(SLUG));
    expect(result.current.ready).toBe(true);
    expect(result.current.ids).toEqual(["p1"]);
    act(() => writeWishlist(SLUG, ["p1", "p2"]));
    expect(result.current.ids).toEqual(["p1", "p2"]);
    act(() => result.current.remove("p1"));
    expect(result.current.ids).toEqual(["p2"]);
  });

  it("ignores other stores' lists and follows other tabs through the storage event", () => {
    save(SLUG, ["p1"]);
    const { result } = renderHook(() => useStoreWishlist(SLUG));
    act(() => writeWishlist("other-shop", ["p9"]));
    expect(result.current.ids).toEqual(["p1"]);
    act(() => {
      window.dispatchEvent(new CustomEvent(WISHLIST_EVENT, { detail: {} }));
    });
    expect(result.current.ids).toEqual(["p1"]);
    // Another tab saves a product: the browser fires "storage" here.
    save(SLUG, ["p1", "p2"]);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "kgosi-wishlist:other-shop" }));
    });
    expect(result.current.ids).toEqual(["p1"]);
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: wishlistKey(SLUG) }));
    });
    expect(result.current.ids).toEqual(["p1", "p2"]);
    // The other tab cleared all storage.
    window.localStorage.clear();
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(result.current.ids).toEqual([]);
  });

  it("counts only products the store still lists, and stops listening on unmount", () => {
    save(SLUG, ["p1", "gone"]);
    const { result, unmount } = renderHook(() => useStoreWishlist(SLUG, ["p1", "p2"]));
    expect(result.current.ids).toEqual(["p1"]);
    expect(saved(SLUG)).toEqual(["p1"]);
    const { result: none } = renderHook(() => useStoreWishlist(SLUG, []));
    expect(none.current.ids).toEqual([]);
    const off = vi.spyOn(window, "removeEventListener");
    unmount();
    expect(off).toHaveBeenCalledWith(WISHLIST_EVENT, expect.any(Function));
    expect(off).toHaveBeenCalledWith("storage", expect.any(Function));
  });
});

describe("StoreWishlist", () => {
  const items = products.map(toSMProduct);

  it("shows the original empty state, whose button goes to the store's shop", async () => {
    await mount(<StoreWishlist slug={SLUG} products={items} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Wishlist");
    expect(screen.getByText("Saved — 0 pieces")).toBeInTheDocument();
    expect(screen.getByText("Nothing saved yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Browse the collection" }));
    expect(nav.push).toHaveBeenCalledWith(`/${SLUG}/shop`);
  });

  it("lists saved products that the store still sells, each with a remove button", async () => {
    save(SLUG, ["p2", "gone"]);
    await mount(<StoreWishlist slug={SLUG} products={items} />);
    expect(screen.getByText("Saved — 1 piece")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Blue Tee/ })).toHaveAttribute("href", `/${SLUG}/p/blue-tee`);
    expect(screen.queryByText("Red Hat")).toBeNull();
    // The product the store no longer lists leaves the saved list too.
    expect(saved(SLUG)).toEqual(["p2"]);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Remove Blue Tee from wishlist" }));
    });
    expect(screen.getByText("Nothing saved yet")).toBeInTheDocument();
    expect(window.localStorage.getItem(wishlistKey(SLUG))).toBeNull();
  });
});

describe("StoreShell header", () => {
  const contact = { email: null, whatsapp: null, instagram: null, facebook: null };
  const shell = (node: ReactNode, productIds = ["p1", "p2"]) => (
    <StoreCartProvider slug={SLUG} products={products} deliveryCents={0}>
      <StoreShell
        slug={SLUG}
        name="Chrome Shop"
        logo={null}
        announcement="Hello"
        categories={[]}
        contact={contact}
        productIds={productIds}
      >
        {node}
      </StoreShell>
    </StoreCartProvider>
  );

  it("counts the store's saved products on the wishlist icon", async () => {
    save(SLUG, ["p1", "p2", "gone"]);
    await mount(shell(<main>page</main>));
    const header = screen.getByRole("banner");
    const wish = within(header).getByRole("link", { name: "Wishlist" });
    expect(wish).toHaveAttribute("href", `/${SLUG}/wishlist`);
    expect(wish).toHaveTextContent("2");
    await act(async () => removeFromWishlist(SLUG, "p1"));
    expect(within(header).getByRole("link", { name: "Wishlist" })).toHaveTextContent("1");
    // The footer's Shop column links the same page.
    expect(within(screen.getByRole("contentinfo")).getByRole("link", { name: "Wishlist" })).toHaveAttribute(
      "href",
      `/${SLUG}/wishlist`,
    );
  });

  it("puts the cursor in the search box when already on the shop page", async () => {
    nav.pathname = `/${SLUG}/shop`;
    await mount(shell(<input id={SEARCH_INPUT_ID} aria-label="Search products" />));
    const link = screen.getByRole("link", { name: "Search" });
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    act(() => {
      link.dispatchEvent(click);
    });
    expect(click.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(screen.getByLabelText("Search products"));
  });

  it("follows the search link everywhere else, or when the box isn't there", async () => {
    // jsdom can't navigate; stop the browser's own follow after the app's handlers.
    const stay = (e: Event) => e.preventDefault();
    window.addEventListener("click", stay);
    await mount(shell(<main>page</main>));
    const away = new MouseEvent("click", { bubbles: true, cancelable: true });
    // Next's Link cancels the browser's own navigation and routes itself; the
    // shell must not stop that, so the router is asked to go to the shop.
    const onLink = vi.fn();
    screen.getByRole("link", { name: "Search" }).addEventListener("click", onLink);
    act(() => {
      screen.getByRole("link", { name: "Search" }).dispatchEvent(away);
    });
    expect(onLink).toHaveBeenCalled();
    expect(document.activeElement).toBe(document.body);
    cleanup();
    nav.pathname = `/${SLUG}/shop`;
    await mount(shell(<main>loading</main>));
    act(() => {
      fireEvent.click(screen.getByRole("link", { name: "Search" }));
    });
    expect(document.activeElement).toBe(document.body);
    window.removeEventListener("click", stay);
  });
});

describe("A store's Wishlist and Shipping & returns pages", () => {
  const store = (over: Record<string, unknown> = {}) => ({
    id: "s1",
    slug: SLUG,
    name: "Chrome Shop",
    status: "open",
    deliveryCents: 6000,
    contactEmail: "hi@example.test",
    whatsapp: null,
    ...over,
  });
  const params = (slug = SLUG) => ({ params: Promise.resolve({ store: slug }) });

  it("404s for a store that doesn't exist", async () => {
    await expect(StoreWishlistPage(params("nope"))).rejects.toThrow("NOT_FOUND");
    await expect(StoreShippingPage(params("nope"))).rejects.toThrow("NOT_FOUND");
    await expect(ShippingGuard({ children: null, ...params("nope") })).rejects.toThrow("NOT_FOUND");
  });

  it("leaves a store on hold to the layout's break page", async () => {
    db.store = store({ status: "on_hold" });
    expect(await StoreWishlistPage(params())).toBeNull();
    expect(await StoreShippingPage(params())).toBeNull();
    expect(await ShippingGuard({ children: "page", ...params() })).toBe("page");
  });

  it("shows the wishlist from the products the server lists now", async () => {
    db.store = store();
    db.products = products;
    save(SLUG, ["p1"]);
    await mount(await StoreWishlistPage(params()));
    expect(screen.getByRole("link", { name: /Red Hat/ })).toHaveAttribute("href", `/${SLUG}/p/red-hat`);
  });

  it("states the store's delivery fee, payment and who handles returns", async () => {
    db.store = store();
    await mount(await StoreShippingPage(params()));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Shipping & returns");
    expect(screen.getByText("Delivery is R60 on every order.")).toBeInTheDocument();
    expect(screen.getByText(/PayFast's secure page/)).toBeInTheDocument();
    expect(screen.getByText(/handled by Chrome Shop/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "hi@example.test" })).toHaveAttribute("href", "mailto:hi@example.test");
  });

  it("has no page for a store without a contact email, so it never points nowhere", async () => {
    db.store = store({ contactEmail: null });
    await expect(StoreShippingPage(params())).rejects.toThrow("NOT_FOUND");
    // The check ahead of the loading outline answers 404 too, so the status
    // is a real 404 and not a 200 with a "not found" page.
    await expect(ShippingGuard({ children: null, ...params() })).rejects.toThrow("NOT_FOUND");
    db.store = store({ contactEmail: "not an email" });
    await expect(StoreShippingPage(params())).rejects.toThrow("NOT_FOUND");
    await expect(ShippingGuard({ children: null, ...params() })).rejects.toThrow("NOT_FOUND");
    db.store = store();
    expect(await ShippingGuard({ children: "page", ...params() })).toBe("page");
  });

  it("shows the original shop's skeletons while loading", async () => {
    for (const Loading of [WishlistLoading, ShippingLoading]) {
      const { container } = render(<Loading />);
      expect(container.firstElementChild).not.toBeNull();
      cleanup();
    }
  });
});

describe("Kgosi's legal links", () => {
  it("are POPIA · Terms · Privacy, in the original footer's order", () => {
    expect(KGOSI_LEGAL).toEqual([
      { label: "POPIA", href: "/privacy#popia" },
      { label: "Terms", href: "/terms" },
      { label: "Privacy", href: "/privacy" },
    ]);
    expect(POPIA_HREF).toBe(`${PRIVACY_HREF}#${POPIA_ANCHOR}`);
    expect(TERMS_HREF).toBe("/terms");
  });

  it("sit in the Kgosi site's footer, after its columns", () => {
    render(<MarketingShell>page</MarketingShell>);
    const footer = screen.getByRole("contentinfo");
    for (const { label, href } of KGOSI_LEGAL) {
      expect(within(footer).getByRole("link", { name: label })).toHaveAttribute("href", href);
    }
    expect(within(footer).getAllByRole("link", { name: "Refund policy" })[0]).toHaveAttribute("href", "/refunds");
  });

  it("are where the cookie banner's privacy link goes", async () => {
    await mount(<CookieBanner />);
    expect(screen.getByRole("link", { name: "Privacy notice" })).toHaveAttribute("href", "/privacy");
  });
});

describe("Privacy notice page", () => {
  it("names Kgosi, its contact and the data it keeps, in the policy page layout", () => {
    const { container } = render(<PrivacyPage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Privacy notice");
    expect(screen.getAllByText(/sole proprietorship of Tshepo Seleke/).length).toBe(1);
    expect(screen.getAllByText(/Gauteng/).length).toBeGreaterThan(0);
    for (const topic of ["Who we are", "What we keep", "Why we keep it", "Cookies and your browser", "Who else handles it", "How long we keep it", "Complaints"]) {
      expect(screen.getByRole("heading", { level: 3, name: topic })).toBeInTheDocument();
    }
    const main = container.querySelector(".sm-app__main") as HTMLElement;
    expect(within(main).getAllByRole("link", { name: "hello@kgosi.shop" })[0]).toHaveAttribute("href", "mailto:hello@kgosi.shop");
    expect(screen.getAllByText(/Newsletter sign-ups:/, { selector: "li" })).toHaveLength(2);
    expect(screen.getAllByText(/PayFast/).length).toBeGreaterThan(0);
    expect(screen.getByText(/hosting provider/)).toBeInTheDocument();
    // How store visits are counted (build plan step 3, lib/visits.ts).
    expect(
      screen.getByText(
        "We count visits only after you agree in the cookie box, with a tag that changes every day and keeps no IP address. Store owners see totals, where visits came from and the most viewed products.",
      ),
    ).toBeInTheDocument();
    expect(screen.getByText(/Last updated 1 January 2027/)).toBeInTheDocument();
  });

  it("has the POPIA section the footers' POPIA link points to", () => {
    const { container } = render(<PrivacyPage />);
    const popia = container.querySelector(`#${POPIA_ANCHOR}`) as HTMLElement;
    expect(popia).toHaveTextContent("Your rights under POPIA");
    expect(popia.closest("h3")).not.toBeNull();
    expect(screen.getByText(/Protection of Personal Information Act/)).toBeInTheDocument();
  });

  it("names the Information Regulator as the complaints body, with a safe outside link", () => {
    render(<PrivacyPage />);
    // The Paystack line approved word for word on 28 Dec, beside PayFast's.
    const paystack = screen.getByText(/^Paystack takes payments/);
    expect(paystack.tagName).toBe("LI");
    expect(paystack.textContent?.replace(/\s+/g, " ").trim()).toBe(
      "Paystack takes payments for stores that choose it: what shoppers pay those stores. You enter your card on Paystack’s own page, so card details never reach Kgosi.",
    );
    expect(paystack.previousElementSibling?.textContent).toMatch(/^\s*PayFast takes payments/);
    const regulator = screen.getByRole("link", { name: "inforegulator.org.za" });
    expect(regulator).toHaveAttribute("href", "https://inforegulator.org.za");
    expect(regulator).toHaveAttribute("rel", "noopener noreferrer");
    expect(screen.getAllByText(/Information Regulator/).length).toBeGreaterThan(1);
    expect(screen.getByRole("link", { name: "terms" })).toHaveAttribute("href", "/terms");
  });
});

describe("Terms page", () => {
  it("states the open plans, trial, billing, cancelling and refunds from lib/plans", () => {
    render(<TermsPage />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Terms");
    expect(screen.getByText("Starter: R575 a month.")).toBeInTheDocument();
    expect(screen.getByText("Middle: R1,035 a month.")).toBeInTheDocument();
    // Pro is announced but not open for sign-up.
    expect(screen.queryByText(/Pro:/)).toBeNull();
    expect(screen.getByText(/R69 each a month/)).toBeInTheDocument();
    expect(screen.getByText(/free 14-day trial/)).toBeInTheDocument();
    expect(screen.getByText(/PayFast's own secure page/)).toBeInTheDocument();
    expect(screen.getByText(/From day 15, your plan is/)).toBeInTheDocument();
    expect(screen.getByText(/within 30 days/)).toBeInTheDocument();
    expect(screen.getByText(/You keep 100% of your sales/)).toBeInTheDocument();
    expect(screen.getByText(/stays open until the end of the month you/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "refund policy" })).toHaveAttribute("href", "/refunds");
    expect(screen.getByRole("link", { name: "pricing page" })).toHaveAttribute("href", "/pricing");
    expect(screen.getByRole("link", { name: "privacy notice" })).toHaveAttribute("href", "/privacy");
    expect(screen.getByText(/Last updated 17 December 2026/)).toBeInTheDocument();
  });

  it("shows the Kgosi page skeleton while the legal pages load", () => {
    for (const Loading of [PrivacyLoading, TermsLoading]) {
      const { container } = render(<Loading />);
      expect(container.firstElementChild).not.toBeNull();
      cleanup();
    }
  });
});

describe("Legal page wording", () => {
  const root = path.resolve(__dirname, "..");
  const banned: [string, RegExp][] = [
    ["VAT", /\bVAT\b/],
    ["em dash", new RegExp("\\u2014")],
    ["old brand name", new RegExp(["Sir", "Miyaki"].join(" "), "i")],
    ["compet", /compet/i],
    ["draft marker", /\bdraft\b|awaiting review|lorem/i],
  ];
  for (const file of ["app/privacy/page.tsx", "app/terms/page.tsx", "lib/legal.ts"]) {
    it(`${file} avoids ruled-out wording`, () => {
      const source = readFileSync(path.join(root, file), "utf8");
      for (const [label, pattern] of banned) {
        expect(pattern.test(source), `${file} contains ${label}`).toBe(false);
      }
    });
  }
});
