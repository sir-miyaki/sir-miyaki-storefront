// GN-recipe: one recipe in a Grocery store. Every other store kind, and a
// recipe the store doesn't have: not found.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { activeProducts, decodeParam, loadStore } from "@/lib/shop/store";
import { hasRecipes, storeRecipe, storeRecipes } from "@/lib/shop/recipes";
import { recipeView } from "@/lib/shop/recipe-view";
import { availableFor } from "@/lib/shop/view";
import { RecipeDetail } from "@/components/storefront/recipes/RecipeDetail";

type Params = Promise<{ store: string; recipe: string }>;

/** Recipes shown under "More recipes". */
const MORE = 3;

async function load(params: Params) {
  const { store: slug, recipe: raw } = await params;
  const store = await loadStore(slug);
  const recipeSlug = decodeParam(raw);
  if (!store || !recipeSlug || !hasRecipes(store.kind)) return null;
  if (store.status !== "open") return { store, recipe: null };
  const recipe = await storeRecipe(store.id, recipeSlug);
  return recipe ? { store, recipe } : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const found = await load(params);
  return found?.recipe ? { title: found.recipe.title } : {};
}

export default async function StoreRecipePage({ params }: { params: Params }) {
  const found = await load(params);
  if (!found) notFound();
  const { store, recipe } = found;
  // A store on hold shows the layout's break page instead.
  if (!recipe) return null;
  const [products, all] = await Promise.all([activeProducts(store.id), storeRecipes(store.id)]);
  const byId = new Map(products.map((p) => [p.id, p]));
  const more = all
    .filter((r) => r.slug !== recipe.slug)
    .slice(0, MORE)
    .map((r) => recipeView(store.slug, r, products));
  return (
    <RecipeDetail
      slug={store.slug}
      recipe={recipeView(store.slug, recipe, products)}
      more={more}
      stockOf={(id, size) => {
        const p = byId.get(id);
        return p ? availableFor(p, size) : 0;
      }}
    />
  );
}
