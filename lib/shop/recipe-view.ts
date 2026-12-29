// How a Grocery store's recipes read on GN-recipes and GN-recipe. Pure and
// client-safe: ingredients are matched against the products the store shows
// now, so a product that is gone, hidden or another store's reads "Not sold
// here", and one with nothing left reads "Sold out" and stays off the bag.
import { formatRand } from "@/lib/plans";
import { availableFor, productHref, type ViewProduct } from "./view";

export interface RecipeRow {
  slug: string;
  title: string;
  summary: string;
  tag: string;
  minutes: number;
  serves: number;
  difficulty: string;
  imageUrl: string | null;
  featured: boolean;
  steps: string[];
  ingredients: { name: string; amount: string; productId: string | null; qty: number }[];
}

export type IngredientState = "in" | "soldout" | "notsold";

export interface IngredientView {
  name: string;
  amount: string;
  state: IngredientState;
  href: string | null;
  /** Price for the recipe's quantity, in cents, for an ingredient in stock. */
  cents: number;
  productId: string | null;
  /** The size to put in the bag ("" for a product sold without sizes). */
  size: string;
  qty: number;
}

export interface RecipeView extends Omit<RecipeRow, "ingredients"> {
  ingredients: IngredientView[];
  /** Ingredients that go in the bag, and what they cost together. */
  bagCount: number;
  bagCents: number;
}

/** The size of a product to add for a recipe: none, or the first size with stock. */
function sizeToAdd(p: Pick<ViewProduct, "stock" | "sizes">): string | null {
  if (p.sizes.length === 0) return availableFor(p, "") > 0 ? "" : null;
  const s = p.sizes.find((z) => z.stock > 0);
  return s ? s.label : null;
}

export function recipeView(storeSlug: string, row: RecipeRow, products: ViewProduct[]): RecipeView {
  const byId = new Map(products.map((p) => [p.id, p]));
  const ingredients = row.ingredients.map((ing): IngredientView => {
    const p = ing.productId ? byId.get(ing.productId) : undefined;
    const qty = Math.max(1, Math.min(20, Math.floor(ing.qty)));
    const base = { name: ing.name, amount: ing.amount, qty };
    if (!p) return { ...base, state: "notsold", href: null, cents: 0, productId: null, size: "" };
    const size = sizeToAdd(p);
    const href = productHref(storeSlug, p.slug);
    if (size === null) return { ...base, state: "soldout", href, cents: 0, productId: p.id, size: "" };
    // Priced for what the bag gets: the recipe's amount, capped at what's in stock.
    return { ...base, state: "in", href, cents: p.priceCents * Math.min(qty, availableFor(p, size)), productId: p.id, size };
  });
  const inBag = ingredients.filter((i) => i.state === "in");
  return {
    ...row,
    ingredients,
    bagCount: inBag.length,
    bagCents: inBag.reduce((sum, i) => sum + i.cents, 0),
  };
}

/** The filter chips on GN-recipes, in the drawn order. */
export const RECIPE_FILTERS = [
  { value: "all", label: "All" },
  { value: "season", label: "Season" },
  { value: "quick", label: "Quick" },
  { value: "under-150", label: "Under R150" },
] as const;
export type RecipeFilter = (typeof RECIPE_FILTERS)[number]["value"];

export function parseFilter(raw: unknown): RecipeFilter {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return RECIPE_FILTERS.some((f) => f.value === v) ? (v as RecipeFilter) : "all";
}

export function matchesFilter(r: RecipeView, filter: RecipeFilter): boolean {
  if (filter === "season") return r.tag === "Season";
  if (filter === "quick") return r.tag === "Quick";
  if (filter === "under-150") return r.bagCount > 0 && r.bagCents < 15000;
  return true;
}

/** "Season · 10 min" */
export function recipeKicker(r: Pick<RecipeRow, "tag" | "minutes">): string {
  return r.tag ? `${r.tag} · ${r.minutes} min` : `${r.minutes} min`;
}

/** "Serves 4 · 2 ingredients from the shop, R125" */
export function recipeShopLine(r: RecipeView): string {
  const n = r.bagCount;
  return `Serves ${r.serves} · ${n} ${n === 1 ? "ingredient" : "ingredients"} from the shop, ${formatRand(r.bagCents)}`;
}

/** "Add 2 items to bag · R125" */
export function bagButtonLabel(r: RecipeView): string {
  return `Add ${r.bagCount} ${r.bagCount === 1 ? "item" : "items"} to bag · ${formatRand(r.bagCents)}`;
}

/** The note under the ingredients: one sentence per sold-out ingredient, then the cupboard line. */
export function ingredientNote(r: RecipeView): string {
  const parts = r.ingredients.filter((i) => i.state === "soldout").map((i) => `${shortName(i.name)} is sold out, so it stays off your bag.`);
  if (r.ingredients.some((i) => i.state === "notsold")) parts.push("Ingredients the shop doesn’t sell are listed so you can check your cupboard.");
  return parts.join(" ");
}

/** "Olive oil (500 ml)" reads "Olive oil" in the note, as drawn. */
export function shortName(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*$/, "").trim() || name;
}
