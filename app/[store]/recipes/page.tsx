// GN-recipes: a Grocery store's recipe list. Every other store kind: not found.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { activeProducts, loadStore } from "@/lib/shop/store";
import { hasRecipes, storeRecipes } from "@/lib/shop/recipes";
import { parseFilter, recipeView } from "@/lib/shop/recipe-view";
import { RecipeList } from "@/components/storefront/recipes/RecipeList";

export const metadata: Metadata = { title: "Recipes" };

type Props = { params: Promise<{ store: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function StoreRecipesPage({ params, searchParams }: Props) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store || !hasRecipes(store.kind)) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const [rows, products, query] = await Promise.all([storeRecipes(store.id), activeProducts(store.id), searchParams]);
  const recipes = rows.map((r) => recipeView(store.slug, r, products));
  return <RecipeList slug={store.slug} recipes={recipes} filter={parseFilter(query.show)} />;
}
