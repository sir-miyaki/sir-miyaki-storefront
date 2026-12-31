// Step 16, HD-product: a Categories store's product page on the Grocery
// template, with Categories crumbs, the delivery box, Size and weight (the
// vase drawing and its rows), Made of, Care, Returns and "Goes with". A
// Grocery product keeps its own page. The demo rows are read, never changed;
// the test's own store carries a random suffix and is removed in afterAll.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { randomBytes } from "node:crypto";

const req = vi.hoisted(() => ({ headers: new Headers() }));
vi.mock("next/headers", () => ({ headers: async () => req.headers }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

import { prisma } from "@/lib/db";
import ProductPage from "@/app/[store]/p/[product]/page";
import { CartContext } from "@/app/cart/CartProvider";
import { deliveryBoxTitle, specRows, specValue, vaseLabel } from "@/lib/shop/shelf-product";
import { seeSetLabel } from "@/lib/shop/shelf-sets";

const DEMO = "kgosi-demo-home-decor";
const SUFFIX = randomBytes(4).toString("hex");
let plain: { id: string; slug: string };

async function page(store: string, product: string) {
  const node = (await ProductPage({ params: Promise.resolve({ store, product }) })) as ReactNode;
  let out!: ReturnType<typeof render>;
  await act(async () => {
    out = render(<CartContext.Provider value={{ add: vi.fn(), openDrawer: vi.fn() } as never}>{node}</CartContext.Provider>);
  });
  return out;
}

beforeAll(async () => {
  document.cookie = "kgosi-count-visits=0; Path=/";
  plain = await prisma.store.create({
    data: {
      slug: `hdp-${SUFFIX}`,
      name: `Decor ${SUFFIX}`,
      kind: "Home decor",
      deliveryCents: 0,
      subscription: { create: { plan: "starter", status: "active", amountCents: 57500 } },
    },
  });
  await prisma.storeProduct.create({ data: { storeId: plain.id, slug: "lamp", name: "Lamp", priceCents: 50000, stock: 2, specs: ["Height|40 cm", "broken", "|x", "Width|"] } });
});
afterEach(() => cleanup());
afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: plain.id } });
});

describe("HD-product words", () => {
  it("reads the Size and weight rows and leaves out a row without both parts", () => {
    const rows = specRows(["Height|32 cm", "nope", "|7 cm", "Weight| ", " Width | 16 cm "]);
    expect(rows).toEqual([
      { label: "Height", value: "32 cm" },
      { label: "Width", value: "16 cm" },
    ]);
    expect(specValue(rows, "Width")).toBe("16 cm");
    expect(specValue(rows, "Opening")).toBeNull();
    expect(specRows(Array.from({ length: 12 }, (_, i) => `R${i}|${i}`))).toHaveLength(8);
  });
  it("words the delivery box and the drawing's label as drawn", () => {
    expect(deliveryBoxTitle(9500, 150000)).toBe("Delivery R95, free over R1,500");
    expect(deliveryBoxTitle(9500, null)).toBe("Delivery R95");
    expect(deliveryBoxTitle(0, null)).toBe("Delivery is free");
    expect(vaseLabel("32 cm", "16 cm")).toBe("The vase is 32 cm high and 16 cm wide");
    expect(seeSetLabel("The reading corner")).toBe("See the reading corner set");
  });
});

describe("HD-product", () => {
  it("draws the vase as drawn: Categories crumbs, delivery box, Size and weight, Made of, Goes with", async () => {
    const { container } = await page(DEMO, "textured-stoneware-vase");
    const crumbs = container.querySelector("section")!;
    expect(crumbs.textContent).toBe("Categories / Living room / Textured stoneware vase");
    expect(screen.getByRole("link", { name: "Categories" })).toHaveAttribute("href", `/${DEMO}/categories`);
    expect(screen.getByRole("link", { name: "Living room" })).toHaveAttribute("href", `/${DEMO}/categories/demo_home_decor_living-room`);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Textured stoneware vase");
    expect(screen.getByText("Delivery R95, free over R1,500")).toBeInTheDocument();
    expect(screen.getByText("Arrives in 2 to 4 working days in Gauteng, packed in recycled paper so it does not break.")).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "The vase is 32 cm high and 16 cm wide" })).toBeInTheDocument();
    const rows = [...container.querySelectorAll("tr")].map((r) => r.textContent);
    expect(rows).toEqual(["Height32 cm", "Width16 cm", "Opening7 cm", "Weight1.4 kg"]);
    expect(screen.getByText(/^Stoneware clay, matte outside/)).toBeInTheDocument();
    const heads = screen.getAllByRole("button", { expanded: true }).map((b) => b.textContent);
    expect(heads).toEqual(["Size and weightremove", "Made ofremove"]);
    const closed = screen.getAllByRole("button", { expanded: false }).map((b) => b.textContent);
    expect(closed).toEqual(["Careadd", "Returnsadd"]);
    fireEvent.click(screen.getByRole("button", { name: /Returns/ }));
    expect(screen.getByRole("link", { name: "See Delivery & returns." })).toHaveAttribute("href", `/${DEMO}/shipping`);
    expect(screen.getByText("Goes with")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2, name: "Pieces that sit well with it" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the reading corner set" })).toHaveAttribute("href", `/${DEMO}/sets/reading-corner`);
    const goes = [...container.querySelectorAll('a[href*="/p/"]')].map((a) => a.getAttribute("href"));
    expect(goes).toEqual([`/${DEMO}/p/ring-vase`, `/${DEMO}/p/dried-palm-leaves-in-vase`, `/${DEMO}/p/ceramic-shapes-set-of-5`]);
    expect(screen.getByText("Living room · H 24 cm · Ceramic")).toBeInTheDocument();
  });
  it("leaves out the parts a real store's product has no words for", async () => {
    const { container } = await page(plain.slug, "lamp");
    expect(container.querySelector("svg[role=img]")).toBeNull();
    expect(screen.queryByText(/^Delivery R/)).toBeNull();
    expect([...container.querySelectorAll("tr")].map((r) => r.textContent)).toEqual(["Height40 cm"]);
    expect(screen.queryByRole("button", { name: /Made of|Care/ })).toBeNull();
    expect(screen.queryByRole("link", { name: /^See the .* set$/ })).toBeNull();
  });
  it("keeps the Grocery product page as it was", async () => {
    const grocery = await prisma.storeProduct.findFirst({ where: { store: { slug: "kgosi-demo-grocery" }, active: true, sizes: { none: {} } }, select: { slug: true } });
    const { container } = await page("kgosi-demo-grocery", grocery!.slug);
    expect(container.querySelector("section")!.textContent).toMatch(/^Aisles \//);
    expect(screen.getByRole("heading", { level: 2, name: "You might also like" })).toBeInTheDocument();
    expect(screen.getByText("More from the store")).toBeInTheDocument();
    expect(screen.queryByText("Goes with")).toBeNull();
    expect(screen.getAllByRole("button", { expanded: true }).map((b) => b.textContent)).toEqual(["Deliveryremove"]);
  });
});
