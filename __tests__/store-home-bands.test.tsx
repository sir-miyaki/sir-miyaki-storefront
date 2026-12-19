// The store home's sections beyond the hero text: the hero's glass card and
// second button, the RunwayBand with one of the store's own product photos in
// the film's frame, and "The list" band at the foot. No database: products are
// plain objects. The original RunwayBand keeps its own clip and words.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";

vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

import { StoreHome, featuredProduct, spotlightProduct } from "@/components/storefront/StoreHome";
import { RunwayBand } from "@/app/(home)/RunwayBand";
import { StoreCartProvider } from "@/components/storefront/StoreCartProvider";
import { PLACEHOLDER_IMAGE, toSMProduct, type StoreItem, type ViewProduct } from "@/lib/shop/view";

const SLUG = "band-shop";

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

const rows: ViewProduct[] = [
  product({ id: "a", slug: "loaf", name: "Sourdough loaf", priceCents: 7500, category: "Bread", tag: "New", imageUrl: "https://img.example.test/loaf.jpg" }),
  product({ id: "b", slug: "rye", name: "Seeded rye", priceCents: 8500, category: "Bread", imageUrl: "https://img.example.test/rye.jpg" }),
  product({ id: "c", slug: "cake", name: "Carrot cake", priceCents: 42000, category: "Cakes", stock: 0, createdAt: "2026-06-01T00:00:00Z" }),
];

const join = async () => ({ done: true });

async function mount(items: StoreItem[], extra: Partial<Parameters<typeof StoreHome>[0]> = {}) {
  await act(async () => {
    render(
      <StoreCartProvider slug={SLUG} products={rows} deliveryCents={4000}>
        <StoreHome
          slug={SLUG}
          name="Band Bakery"
          kind="Bakery"
          tagline="Bread baked to order"
          about={"We bake on Fridays.\nOrder by Thursday."}
          heroImage={null}
          products={items}
          categories={[{ value: "all", label: "All" }]}
          joinAction={join}
          {...extra}
        />
      </StoreCartProvider>,
    );
  });
}

afterEach(() => {
  cleanup();
  window.localStorage.clear();
  vi.unstubAllGlobals();
});

describe("featuredProduct and spotlightProduct", () => {
  const items = rows.map(toSMProduct);

  it("feature the newest piece in stock, first listed on a tie", () => {
    expect(featuredProduct(items)?.id).toBe("a");
    expect(featuredProduct([items[2]])).toBeNull();
    const newer = toSMProduct(product({ id: "d", createdAt: "2026-03-01T00:00:00Z" }));
    expect(featuredProduct([...items, newer])?.id).toBe("d");
    // A piece with no date counts as the oldest.
    const noDate = { ...items[0], createdAt: undefined };
    expect(featuredProduct([noDate, items[1]])?.id).toBe("b");
    expect(featuredProduct([noDate])?.id).toBe("a");
    expect(featuredProduct([{ ...items[0], createdAt: "not a date" }])?.id).toBe("a");
  });

  it("put another piece with a photo in the band, else the featured one, else none", () => {
    expect(spotlightProduct(items, items[0])?.id).toBe("b");
    expect(spotlightProduct([items[0], items[2]], items[0])?.id).toBe("a");
    expect(spotlightProduct([items[2]], null)).toBeNull();
    expect(spotlightProduct([], null)).toBeNull();
    expect(items[2].image).toBe(PLACEHOLDER_IMAGE);
  });
});

describe("StoreHome sections", () => {
  it("lays out hero, about, RunwayBand, collection and the list, in the original's order", async () => {
    await mount(rows.map(toSMProduct), { descriptions: { b: "Dense rye with seeds." } });
    const main = document.querySelector("main")!;
    const order = [...main.children].map((el) => el.id || el.getAttribute("aria-label") || el.tagName.toLowerCase());
    expect(order.indexOf("about")).toBeGreaterThan(0);
    expect(order.indexOf("runway")).toBe(order.indexOf("about") + 1);
    expect(main.lastElementChild).toHaveAttribute("aria-labelledby", "the-list-title");

    // Hero: two buttons and the glass card with the newest piece in stock.
    expect(screen.getByRole("link", { name: /Shop the collection/ })).toHaveAttribute("href", `/${SLUG}/shop`);
    expect(screen.getByRole("link", { name: "Our story" })).toHaveAttribute("href", `/${SLUG}#about`);
    const card = screen.getAllByRole("link").find((a) => a.textContent?.includes("Sourdough loaf") && a.textContent?.includes("R75"));
    expect(card).toHaveAttribute("href", `/${SLUG}/p/loaf`);
    expect(card).toHaveTextContent("New");

    // RunwayBand: the store's own photo in the 9:16 frame and its words.
    const band = document.getElementById("runway")!;
    expect(band).toHaveAttribute("aria-label", "Seeded rye");
    expect(band.className).toBe("sm-runway");
    const photo = band.querySelector("img")!;
    expect(photo).toHaveAttribute("src", "https://img.example.test/rye.jpg");
    expect((photo.parentElement as HTMLElement).style.aspectRatio).toBe("9 / 16");
    expect(within(band).getByText("Bread")).toBeInTheDocument();
    expect(within(band).getByRole("heading", { level: 2, name: "Seeded rye" })).toBeInTheDocument();
    expect(within(band).getByText("Dense rye with seeds.")).toBeInTheDocument();
    expect(within(band).getByRole("link", { name: "R85 · View the piece" })).toHaveAttribute("href", `/${SLUG}/p/rye`);
    expect(within(band).queryByText(/Demo footage/)).toBeNull();
    expect(band.querySelector("video")).toBeNull();

    // The list band with the store's consent line.
    expect(screen.getByRole("heading", { level: 2, name: "Early access to every drop" })).toBeInTheDocument();
    expect(screen.getByText("Get news from Band Bakery. Unsubscribe any time.")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Sir Miyaki/i);
  });

  it("leaves out the band text when a piece has no description, and the band when no piece has a photo", async () => {
    await mount([toSMProduct(rows[1])]);
    const band = document.getElementById("runway")!;
    expect(within(band).getByRole("heading", { level: 2, name: "Seeded rye" })).toBeInTheDocument();
    expect(band.querySelectorAll("p")).toHaveLength(1);
    cleanup();
    await mount([toSMProduct(rows[2])], { about: "Only one line." });
    expect(document.getElementById("runway")).toBeNull();
    // No about text beyond the lead: no second button, and no card when nothing is in stock.
    expect(screen.queryByRole("link", { name: "Our story" })).toBeNull();
    expect(screen.getByRole("heading", { level: 2, name: "Early access to every drop" })).toBeInTheDocument();
  });
});

describe("StoreHome hero photo and chips", () => {
  it("uses the store's own hero photo, and the chips filter by the store's categories", async () => {
    await mount(rows.map(toSMProduct), {
      heroImage: "https://img.example.test/hero.jpg",
      categories: [
        { value: "all", label: "All" },
        { value: "Cakes", label: "Cakes" },
      ],
    });
    expect(document.querySelector('section img[src="https://img.example.test/hero.jpg"]')).not.toBeNull();
    const grid = screen.getByText(/Index — 3 pieces/).closest("section")!;
    await act(async () => {
      fireEvent.click(within(grid).getByRole("tab", { name: /Cakes/ }));
    });
    const names = [...grid.querySelectorAll("a")].map((a) => a.getAttribute("href"));
    expect(names).toEqual([`/${SLUG}/p/cake`]);
  });
});

describe("RunwayBand", () => {
  it("keeps the original clip and words by default", () => {
    // Without matchMedia the band shows its still poster, which carries the
    // clip's description (jsdom 31 has matchMedia, so take it away here).
    vi.stubGlobal("matchMedia", undefined);
    render(<RunwayBand />);
    const band = document.getElementById("runway")!;
    expect(band).toHaveAttribute("aria-label", "In motion");
    expect(within(band).getByText("In motion")).toBeInTheDocument();
    expect(within(band).getByRole("heading", { level: 2, name: "Made to move." })).toBeInTheDocument();
    expect(within(band).getByText("See how each piece falls and moves before you choose your size.")).toBeInTheDocument();
    expect(within(band).getByText("Demo footage: cottonbro studio, Pexels")).toBeInTheDocument();
    expect(within(band).getByRole("img", { name: "A model walking a runway" })).toBeInTheDocument();
  });

  it("takes its own frame and words, and can drop the text and the small print", () => {
    render(<RunwayBand media={<div data-testid="frame" />} label="Piece" kicker="K" title="T" text="" note={null} />);
    const band = document.getElementById("runway")!;
    expect(screen.getByTestId("frame")).toBeInTheDocument();
    expect(band).toHaveAttribute("aria-label", "Piece");
    expect(band.querySelectorAll("p")).toHaveLength(0);
  });
});
