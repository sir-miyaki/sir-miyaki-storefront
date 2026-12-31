/**
 * Kgosi site building blocks and the home route's demo store loading.
 * The pages themselves are covered in marketing.test.tsx.
 */
import { describe, it, expect, afterEach, vi, beforeEach } from "vitest";
import { render, screen, cleanup } from "@testing-library/react";

const findMany = vi.fn();
vi.mock("@/lib/db", () => ({ prisma: { store: { findMany: (...args: unknown[]) => findMany(...args) } } }));

import HomePage from "@/app/page";
import { DemoStores } from "@/components/marketing/DemoStores";
import { DemoStoreGridSkeleton } from "@/components/marketing/Skeletons";
import { HeroCard, Pillars } from "@/components/marketing/Sections";
import { productsLine } from "@/components/marketing/Home";
import { PLANS } from "@/lib/plans";

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  findMany.mockReset();
});

describe("Pillars", () => {
  it("lays three pillars in the original three-up grid", () => {
    const { container } = render(
      <Pillars
        items={[
          { icon: "bolt", title: "One", body: "a" },
          { icon: "bolt", title: "Two", body: "b" },
          { icon: "bolt", title: "Three", body: "c" },
        ]}
      />,
    );
    const list = container.querySelector("ul") as HTMLElement;
    expect(list.className).not.toMatch(/pillars4/);
    expect(screen.getAllByRole("heading", { level: 3 })).toHaveLength(3);
  });
});

describe("HeroCard", () => {
  it("shows the kicker and line, and leaves out an empty note", () => {
    const { container } = render(<HeroCard kicker="Free for 14 days" line="R575 a month" />);
    expect(screen.getByText("Free for 14 days")).toBeInTheDocument();
    expect(screen.getByText("R575 a month")).toBeInTheDocument();
    expect(container.querySelectorAll("span")).toHaveLength(2);
  });
});

describe("productsLine", () => {
  it("names the product limit when the plan has one", () => {
    expect(productsLine(PLANS[0])).toBe("Photos, prices in rand, sizes and stock. Up to 150 on Starter.");
  });

  it("leaves the limit out for a plan without one", () => {
    expect(productsLine({ ...PLANS[0], productLimit: null })).toBe("Photos, prices in rand, sizes and stock.");
  });
});

describe("Home route", () => {
  it("renders at once and streams the demo stores in behind a placeholder", () => {
    const el = HomePage();
    const slot = el.props.demoSlot;
    expect(slot.props.fallback.type).toBe(DemoStoreGridSkeleton);
    expect(slot.props.children.type).toBe(DemoStores);
    // Nothing on the page waits on the database before it's sent.
    expect(findMany).not.toHaveBeenCalled();
  });

  it("reads open demo stores with their first two product photos", async () => {
    findMany.mockResolvedValue([
      {
        slug: "kgosi-demo-streetwear",
        name: "Kgosi demo: Streetwear",
        kind: "Streetwear",
        tagline: "Tees and hoodies.",
        logoUrl: null,
        products: [{ imageUrl: "https://example.test/a.jpg" }, { imageUrl: "https://example.test/b.jpg" }],
      },
      {
        slug: "kgosi-demo-bakery",
        name: "Kgosi demo: Bakery",
        kind: "Bakery",
        tagline: null,
        logoUrl: "https://example.test/logo.png",
        products: [],
      },
      {
        slug: "kgosi-demo-beauty",
        name: "Kgosi demo: Beauty",
        kind: "Beauty",
        tagline: "",
        logoUrl: null,
        products: [],
      },
    ]);
    render(await DemoStores());
    const args = findMany.mock.calls[0][0];
    expect(args.where).toEqual({ isDemo: true, status: "open", slug: { notIn: ["kgosi-demo-grocery", "kgosi-demo-home-decor", "kgosi-demo-handmade-gifts", "kgosi-demo-kids-toys", "kgosi-demo-pet-supplies", "kgosi-demo-phone-accessories"] } });
    expect(args.select.products.take).toBe(2);
    expect((screen.getByAltText("Kgosi demo: Streetwear") as HTMLImageElement).src).toBe("https://example.test/a.jpg");
    // No product photos yet: the store's logo stands in.
    expect((screen.getByAltText("Kgosi demo: Bakery") as HTMLImageElement).src).toBe("https://example.test/logo.png");
    expect(screen.getByText("Bakery")).toBeInTheDocument();
    // No photo and no logo: the card keeps its empty photo frame.
    expect(screen.queryByAltText("Kgosi demo: Beauty")).toBeNull();
    expect(screen.getByText("Kgosi demo: Beauty")).toBeInTheDocument();
  });

  it("still renders, with no demo stores, when the database can't be reached", async () => {
    findMany.mockRejectedValue(new Error("down"));
    render(await DemoStores());
    expect(screen.getByText(/Demo stores are being set up/)).toBeInTheDocument();
  });
});
