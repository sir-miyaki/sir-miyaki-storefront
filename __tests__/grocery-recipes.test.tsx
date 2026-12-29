// GN-recipes and GN-recipe (canvas 2): a Grocery store's recipes, rendered as
// the async server components they are against the helper's own test
// database. Every row made here carries a random suffix and is removed in afterAll.
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";

const nav = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  useRouter: () => ({ push: nav.push, refresh: vi.fn(), back: vi.fn(), replace: vi.fn() }),
  usePathname: () => "/",
}));

import { prisma } from "@/lib/db";
import RecipesPage, { metadata as listMetadata } from "@/app/[store]/recipes/page";
import RecipePage, { generateMetadata } from "@/app/[store]/recipes/[recipe]/page";
import { hasRecipes, storeRecipe } from "@/lib/shop/recipes";
import {
  bagButtonLabel,
  ingredientNote,
  matchesFilter,
  parseFilter,
  recipeKicker,
  recipeShopLine,
  recipeView,
  shortName,
  type RecipeRow,
} from "@/lib/shop/recipe-view";
import { withRecipe } from "@/components/storefront/recipes/AddRecipeToBag";
import { RecipePhoto } from "@/components/storefront/recipes/RecipeParts";
import { ICON_NAMES } from "@/app/fonts";

const SUFFIX = randomBytes(4).toString("hex");
const storeIds: string[] = [];

type Store = { id: string; slug: string };
let grocery: Store;
let bakery: Store;
let held: Store;
let empty: Store;
const ids: Record<string, string> = {};

async function makeStore(tag: string, data: Record<string, unknown> = {}): Promise<Store> {
  const s = await prisma.store.create({
    data: {
      slug: `gr-${tag}-${SUFFIX}`,
      name: `Recipes ${tag} ${SUFFIX}`,
      ...data,
      subscription: { create: { plan: "starter", status: "active", amountCents: 57500 } },
    },
  });
  storeIds.push(s.id);
  return s;
}

async function product(store: Store, slug: string, name: string, priceCents: number, stock: number, extra: Record<string, unknown> = {}) {
  const p = await prisma.storeProduct.create({ data: { storeId: store.id, slug, name, priceCents, stock, ...extra } });
  ids[slug] = p.id;
  return p;
}

const params = (store: string) => Promise.resolve({ store });
const recipeParams = (store: string, recipe: string) => Promise.resolve({ store, recipe });
const query = (q: Record<string, string> = {}) => Promise.resolve(q);

async function nextError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (err) {
    return String((err as { digest?: string }).digest ?? (err as Error).message);
  }
  return "no error";
}

async function show(node: ReactNode) {
  let out!: ReturnType<typeof render>;
  await act(async () => {
    out = render(<>{node}</>);
  });
  return out;
}

beforeAll(async () => {
  grocery = await makeStore("grocery", { kind: "Grocery" });
  bakery = await makeStore("bakery", { kind: "Food" });
  held = await makeStore("held", { kind: "Grocery", status: "on_hold" });
  empty = await makeStore("empty", { kind: "Grocery" });
  const other = await makeStore("other", { kind: "Grocery" });
  await product(grocery, "strawberries", "Strawberries", 4500, 30);
  await product(grocery, "red-onions", "Red onions (2 kg)", 3500, 30);
  await product(grocery, "olive-oil", "Olive oil (500 ml)", 5400, 0);
  await product(grocery, "potatoes", "Potatoes (7 kg)", 8900, 30);
  await product(grocery, "rice", "Long-grain rice (2 kg)", 5400, 30);
  await product(grocery, "old", "Old stock", 1000, 9, { active: false });
  await product(grocery, "eggs", "Eggs", 6000, 0, { sizes: { create: [{ label: "6", stock: 0 }, { label: "12", stock: 3 }] } });
  await product(other, "elsewhere", "Elsewhere", 1000, 9);
  const ing = (name: string, amount: string, productId: string | null, qty = 1, sortOrder = 0) => ({ name, amount, productId, qty, sortOrder });
  await prisma.storeRecipe.create({
    data: {
      storeId: grocery.id,
      slug: "strawberry-and-mint-salad",
      title: "Strawberry and mint salad",
      summary: "Sweet strawberries, thin red onion and fresh mint. Ready in ten minutes.",
      tag: "Season",
      minutes: 10,
      serves: 4,
      difficulty: "Easy",
      featured: true,
      sortOrder: 0,
      steps: [
        "Hull and halve the strawberries.",
        "Slice the onion very thinly and leave it in a little salted water for five minutes.",
        "Drain the onion and toss it with the strawberries, olive oil and torn mint.",
        "Season with pepper and serve straight away.",
      ],
      ingredients: {
        create: [
          ing("Strawberries", "2 punnets, 500 g", ids.strawberries, 2, 0),
          ing("Red onions (2 kg)", "Half an onion", ids["red-onions"], 1, 1),
          ing("Olive oil (500 ml)", "2 tablespoons", ids["olive-oil"], 1, 2),
          ing("Fresh mint", "A small handful", null, 1, 3),
          ing("Salt and black pepper", "To taste", null, 1, 4),
        ],
      },
    },
  });
  await prisma.storeRecipe.create({
    data: {
      storeId: grocery.id,
      slug: "crispy-roast-potatoes",
      title: "Crispy roast potatoes",
      summary: "Golden outside, soft inside. One bag feeds the family twice.",
      tag: "Quick",
      minutes: 45,
      serves: 6,
      sortOrder: 1,
      ingredients: { create: [ing("Potatoes (7 kg)", "", ids.potatoes)] },
    },
  });
  await prisma.storeRecipe.create({
    data: {
      storeId: grocery.id,
      slug: "onion-and-rice-pilaf",
      title: "Onion and rice pilaf",
      summary: "A one-pot supper from the pantry shelf.",
      tag: "Quick",
      minutes: 30,
      serves: 4,
      sortOrder: 2,
      ingredients: { create: [ing("Red onions (2 kg)", "", ids["red-onions"], 1, 0), ing("Long-grain rice (2 kg)", "", ids.rice, 1, 1)] },
    },
  });
  // Odd ingredients: an inactive product, another store's product and a product sold in sizes.
  await prisma.storeRecipe.create({
    data: {
      storeId: grocery.id,
      slug: "odd-one",
      title: "Odd one",
      minutes: 5,
      serves: 1,
      sortOrder: 3,
      ingredients: { create: [ing("Old stock", "", ids.old, 1, 0), ing("Elsewhere", "", ids.elsewhere, 1, 1), ing("Eggs", "", ids.eggs, 1, 2)] },
    },
  });
  await prisma.storeRecipe.create({ data: { storeId: bakery.id, slug: "bread", title: "Bread", minutes: 60, serves: 8 } });
});

afterAll(async () => {
  await prisma.store.deleteMany({ where: { id: { in: storeIds } } });
});

afterEach(() => {
  cleanup();
  nav.push.mockReset();
  window.localStorage.clear();
});

describe("which stores have recipes", () => {
  it("is Grocery only", () => {
    expect(hasRecipes("Grocery")).toBe(true);
    expect(hasRecipes(" Grocery ")).toBe(true);
    for (const k of ["Food", "Clothing", "Beauty", "grocery", "", null, undefined]) expect(hasRecipes(k)).toBe(false);
  });

  it("refuses other kinds, unknown stores and a store in sign-up", async () => {
    expect(await nextError(RecipesPage({ params: params(bakery.slug), searchParams: query() }))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await nextError(RecipePage({ params: recipeParams(bakery.slug, "bread") }))).toContain("NEXT_HTTP_ERROR_FALLBACK;404");
    expect(await nextError(RecipesPage({ params: params(`nope-${SUFFIX}`), searchParams: query() }))).toContain("404");
    expect(await generateMetadata({ params: recipeParams(bakery.slug, "bread") })).toEqual({});
  });

  it("shows nothing under a store on hold (the layout shows the break page)", async () => {
    expect(await RecipesPage({ params: params(held.slug), searchParams: query() })).toBeNull();
    expect(await RecipePage({ params: recipeParams(held.slug, "anything") })).toBeNull();
  });
});

describe("GN-recipes", () => {
  it("has its title", () => {
    expect(listMetadata).toEqual({ title: "Recipes" });
  });

  it("reads as drawn", async () => {
    const { container } = await show(await RecipesPage({ params: params(grocery.slug), searchParams: query() }));
    expect(container.querySelector("h1")!.innerHTML).toBe("Cook<br>this week");
    expect(screen.getByText("Recipes")).toBeTruthy();
    expect(screen.getByText("Recipes that use what’s in the shop this week. Add every ingredient to your bag in one tap.")).toBeTruthy();
    const chips = within(screen.getByRole("navigation", { name: "Filter recipes" })).getAllByRole("link");
    expect(chips.map((c) => c.textContent)).toEqual(["All (4)", "Season (1)", "Quick (2)", "Under R150 (4)"]);
    expect(chips[0].getAttribute("aria-current")).toBe("page");
    expect(chips.map((c) => c.getAttribute("href"))).toEqual([
      `/${grocery.slug}/recipes`,
      `/${grocery.slug}/recipes?show=season`,
      `/${grocery.slug}/recipes?show=quick`,
      `/${grocery.slug}/recipes?show=under-150`,
    ]);
    expect(screen.getByText("Featured")).toBeTruthy();
    expect(screen.getByText("Season · 10 min")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Strawberry and mint salad");
    expect(screen.getByText("Sweet strawberries, thin red onion and fresh mint. Ready in ten minutes.")).toBeTruthy();
    expect(screen.getByText("Serves 4 · 2 ingredients from the shop, R125")).toBeTruthy();
    expect(screen.getByText("Quick · 45 min")).toBeTruthy();
    expect(screen.getByText("Golden outside, soft inside. One bag feeds the family twice.")).toBeTruthy();
    expect(screen.getByText("Serves 6 · 1 ingredient from the shop, R89")).toBeTruthy();
    expect(screen.getByText("Quick · 30 min")).toBeTruthy();
    expect(screen.getByText("A one-pot supper from the pantry shelf.")).toBeTruthy();
    expect(screen.getByText("Serves 4 · 2 ingredients from the shop, R89")).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Crispy roast potatoes", "Onion and rice pilaf", "Odd one"]);
    const link = screen.getByRole("heading", { level: 2 }).closest("a")!;
    expect(link.getAttribute("href")).toBe(`/${grocery.slug}/recipes/strawberry-and-mint-salad`);
    // No photos in the demo: the drawn photo box stays, empty.
    expect(container.querySelectorAll("img")).toHaveLength(0);
  });

  it("filters by chip, and an unknown filter shows all", async () => {
    await show(await RecipesPage({ params: params(grocery.slug), searchParams: query({ show: "quick" }) }));
    expect(screen.queryByText("Featured")).toBeNull();
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Crispy roast potatoes", "Onion and rice pilaf"]);
    cleanup();
    await show(await RecipesPage({ params: params(grocery.slug), searchParams: query({ show: "season" }) }));
    expect(screen.getByText("Featured")).toBeTruthy();
    expect(screen.queryAllByRole("heading", { level: 3 })).toHaveLength(0);
    expect(parseFilter("bogus")).toBe("all");
    expect(parseFilter(["quick", "season"])).toBe("quick");
    expect(parseFilter(undefined)).toBe("all");
  });

  it("shows the heading and chips with no recipes", async () => {
    await show(await RecipesPage({ params: params(empty.slug), searchParams: query() }));
    expect(screen.getByText("All (0)")).toBeTruthy();
    expect(screen.queryByText("Featured")).toBeNull();
  });
});

describe("GN-recipe", () => {
  it("reads as drawn, ingredients linked, sold out and not sold here", async () => {
    expect(await generateMetadata({ params: recipeParams(grocery.slug, "strawberry-and-mint-salad") })).toEqual({ title: "Strawberry and mint salad" });
    const { container } = await show(await RecipePage({ params: recipeParams(grocery.slug, "strawberry-and-mint-salad") }));
    const back = screen.getByRole("link", { name: /Recipes/ });
    expect(back.getAttribute("href")).toBe(`/${grocery.slug}/recipes`);
    expect(back.textContent).toBe("arrow_back Recipes");
    expect(screen.getByText("Season · 10 min")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Strawberry and mint salad");
    expect(screen.getAllByText("Serves 4")).toHaveLength(2);
    expect(screen.getByText("10 min")).toBeTruthy();
    expect(screen.getByText("Easy")).toBeTruthy();
    expect(screen.getByText("Ingredients")).toBeTruthy();
    const rows = [...container.querySelectorAll("[data-state]")];
    expect(rows.map((r) => r.getAttribute("data-state"))).toEqual(["in", "in", "soldout", "notsold", "notsold"]);
    expect(rows.map((r) => r.textContent)).toEqual([
      "check_boxStrawberries2 punnets, 500 gR90",
      "check_boxRed onions (2 kg)Half an onionR35",
      "blockOlive oil (500 ml)2 tablespoonsSold out",
      "check_box_outline_blankFresh mintA small handfulNot sold here",
      "check_box_outline_blankSalt and black pepperTo tasteNot sold here",
    ]);
    expect(within(rows[0] as HTMLElement).getByRole("link").getAttribute("href")).toBe(`/${grocery.slug}/p/strawberries`);
    expect(within(rows[2] as HTMLElement).getByRole("link").getAttribute("href")).toBe(`/${grocery.slug}/p/olive-oil`);
    expect(within(rows[3] as HTMLElement).queryByRole("link")).toBeNull();
    expect((rows[0].querySelector(".material-symbols-outlined") as HTMLElement).style.fontVariationSettings).toMatch(/FILL.? 1/);
    expect((rows[3].querySelector(".material-symbols-outlined") as HTMLElement).style.fontVariationSettings).toMatch(/FILL.? 0/);
    expect(
      screen.getByText("Olive oil is sold out, so it stays off your bag. Ingredients the shop doesn’t sell are listed so you can check your cupboard."),
    ).toBeTruthy();
    expect(screen.getByRole("button").textContent).toBe("shopping_bagAdd 2 items to bag · R125");
    expect(screen.getByText("Method")).toBeTruthy();
    expect([...container.querySelectorAll("ol li")].map((l) => l.textContent)).toEqual([
      "Hull and halve the strawberries.",
      "Slice the onion very thinly and leave it in a little salted water for five minutes.",
      "Drain the onion and toss it with the strawberries, olive oil and torn mint.",
      "Season with pepper and serve straight away.",
    ]);
    expect(screen.getByText("More recipes")).toBeTruthy();
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["Crispy roast potatoes", "Onion and rice pilaf", "Odd one"]);
    expect(screen.getByText("Quick · 45 min")).toBeTruthy();
  });

  it("adds every in-stock ingredient to the bag and opens it", async () => {
    window.localStorage.setItem(`kgosi-cart:${grocery.slug}`, JSON.stringify([{ productId: ids.strawberries, size: "", qty: 1 }]));
    await show(await RecipePage({ params: recipeParams(grocery.slug, "strawberry-and-mint-salad") }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Add 2 items to bag/ }));
    });
    expect(JSON.parse(window.localStorage.getItem(`kgosi-cart:${grocery.slug}`)!)).toEqual([
      { productId: ids.strawberries, size: "", qty: 3 },
      { productId: ids["red-onions"], size: "", qty: 1 },
    ]);
    expect(nav.push).toHaveBeenCalledWith(`/${grocery.slug}/cart`);
  });

  it("leaves out the method, amounts and sold-out line when a recipe has none", async () => {
    const { container } = await show(await RecipePage({ params: recipeParams(grocery.slug, "crispy-roast-potatoes") }));
    expect(screen.queryByText("Method")).toBeNull();
    expect(screen.queryByText("Easy")).toBeNull();
    expect(container.querySelector("p")?.textContent).toBe("Golden outside, soft inside. One bag feeds the family twice.");
    expect(screen.getByRole("button").textContent).toBe("shopping_bagAdd 1 item to bag · R89");
    expect(screen.queryByText(/sold out/)).toBeNull();
  });

  it("treats inactive and other stores' products as not sold here, and adds the size in stock", async () => {
    const { container } = await show(await RecipePage({ params: recipeParams(grocery.slug, "odd-one") }));
    expect([...container.querySelectorAll("[data-state]")].map((r) => r.getAttribute("data-state"))).toEqual(["notsold", "notsold", "in"]);
    expect(screen.getByText("Ingredients the shop doesn’t sell are listed so you can check your cupboard.")).toBeTruthy();
    expect(screen.queryByText("Summary")).toBeNull();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Add 1 item to bag · R60" }));
    });
    expect(JSON.parse(window.localStorage.getItem(`kgosi-cart:${grocery.slug}`)!)).toEqual([{ productId: ids.eggs, size: "12", qty: 1 }]);
  });

  it("is not found for a missing or malformed recipe", async () => {
    expect(await nextError(RecipePage({ params: recipeParams(grocery.slug, "no-such-recipe") }))).toContain("404");
    expect(await nextError(RecipePage({ params: recipeParams(grocery.slug, "%E0%A4%A") }))).toContain("404");
    expect(await generateMetadata({ params: recipeParams(grocery.slug, "no-such-recipe") })).toEqual({});
    expect(await storeRecipe(grocery.id, "Bad Slug!")).toBeNull();
    expect(await storeRecipe(grocery.id, "a".repeat(81))).toBeNull();
  });
});

describe("recipe wording and bag rules", () => {
  const row: RecipeRow = {
    slug: "x",
    title: "X",
    summary: "",
    tag: "",
    minutes: 5,
    serves: 2,
    difficulty: "",
    imageUrl: null,
    featured: false,
    steps: [],
    ingredients: [
      { name: "Olive oil (500 ml)", amount: "", productId: "a", qty: 1 },
      { name: "Butter", amount: "", productId: "b", qty: 1 },
    ],
  };
  const p = (id: string, stock: number) => ({ id, slug: id, name: id, priceCents: 1000, compareAtCents: null, imageUrl: null, hoverImageUrl: null, galleryUrls: [], tag: "", category: "", stock, createdAt: new Date(), sizes: [] });

  it("says each sold-out ingredient, no cupboard line when all are sold here, and no tag in the kicker", () => {
    const v = recipeView("s", row, [p("a", 0), p("b", 0)]);
    expect(ingredientNote(v)).toBe("Olive oil is sold out, so it stays off your bag. Butter is sold out, so it stays off your bag.");
    expect(recipeKicker(v)).toBe("5 min");
    expect(recipeShopLine(v)).toBe("Serves 2 · 0 ingredients from the shop, R0");
    expect(matchesFilter(v, "under-150")).toBe(false);
    expect(ingredientNote(recipeView("s", row, [p("a", 3), p("b", 3)]))).toBe("");
    expect(bagButtonLabel(recipeView("s", row, [p("a", 3), p("b", 3)]))).toBe("Add 2 items to bag · R20");
    expect(shortName("(500 ml)")).toBe("(500 ml)");
  });

  it("prices an ingredient for what the bag gets when the store has fewer than the recipe asks", () => {
    const v = recipeView("s", { ...row, ingredients: [{ name: "A", amount: "", productId: "a", qty: 3 }] }, [p("a", 2)]);
    expect(v.ingredients[0].cents).toBe(2000);
    expect(bagButtonLabel(v)).toBe("Add 1 item to bag · R20");
  });

  it("keeps the recipe quantity between 1 and 20", () => {
    const v = recipeView("s", { ...row, ingredients: [{ name: "A", amount: "", productId: "a", qty: 99 }, { name: "B", amount: "", productId: "b", qty: 0 }] }, [p("a", 50), p("b", 50)]);
    expect(v.ingredients.map((i) => i.qty)).toEqual([20, 1]);
  });

  it("never adds past stock or the cart's limit", () => {
    expect(withRecipe([{ productId: "a", size: "", qty: 2 }], [{ productId: "a", size: "", qty: 2, max: 3 }, { productId: "b", size: "", qty: 5, max: 2 }])).toEqual([
      { productId: "a", size: "", qty: 3 },
      { productId: "b", size: "", qty: 2 },
    ]);
    expect(withRecipe([], [{ productId: "c", size: "", qty: 1, max: 0 }])).toEqual([{ productId: "c", size: "", qty: 1 }]);
  });

  it("shows a recipe photo only from a safe address", () => {
    const { container } = render(<RecipePhoto src="https://images.example.test/a.jpg" className="x" />);
    expect(container.querySelector("img")!.getAttribute("src")).toBe("https://images.example.test/a.jpg");
    cleanup();
    const bad = render(<RecipePhoto src="javascript:alert(1)" className="x" />);
    expect(bad.container.querySelector("img")).toBeNull();
  });

  it("uses only icons the font has", () => {
    for (const icon of ["check_box", "check_box_outline_blank", "block", "arrow_back", "arrow_forward", "shopping_bag"]) expect(ICON_NAMES).toContain(icon);
  });

  it("puts the drawn recipes in only where the Grocery demo store exists", () => {
    const dir = path.join(process.cwd(), "prisma/migrations");
    const sql = readFileSync(path.join(dir, "20261229230000_grocery_demo_recipes/migration.sql"), "utf8");
    const inserts = sql.split("\n").filter((l) => l.startsWith("INSERT"));
    expect(inserts.length).toBe(11);
    for (const l of inserts.filter((x) => x.includes('INTO "StoreRecipe" '))) expect(l).toContain(`WHERE "slug" = 'kgosi-demo-grocery'`);
    expect(sql).not.toMatch(/data:image/);
  });

  it("gives the migrated Grocery demo store its recipes, every drawn ingredient linked to its own product", async () => {
    const store = await prisma.store.findUniqueOrThrow({ where: { slug: "kgosi-demo-grocery" } });
    const recipes = await prisma.storeRecipe.findMany({ where: { storeId: store.id }, include: { ingredients: { include: { product: true } } }, orderBy: { sortOrder: "asc" } });
    expect(recipes.map((r) => r.slug)).toEqual(["strawberry-and-mint-salad", "crispy-roast-potatoes", "onion-and-rice-pilaf"]);
    const linked = new Map(recipes.flatMap((r) => r.ingredients).map((i) => [i.name, i.product]));
    for (const name of ["Strawberries", "Red onions (2 kg)", "Olive oil (500 ml)", "Potatoes (7 kg)", "Long-grain rice (2 kg)"]) {
      const product = linked.get(name);
      expect(product, name).toBeTruthy();
      expect(product!.storeId).toBe(store.id);
      expect(product!.name).toBe(name);
    }
  });
});
