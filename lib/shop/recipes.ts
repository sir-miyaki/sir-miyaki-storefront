// Reads a Grocery store's recipes for GN-recipes and GN-recipe. Only stores of
// kind Grocery have recipes; every other kind gets none (its pages 404).
import { cache } from "react";
import { prisma } from "@/lib/db";
import { AISLE_KINDS } from "./wording";
import type { RecipeRow } from "./recipe-view";

/** Recipes show only in Grocery stores (the same kinds that say Aisles). */
export function hasRecipes(kind: string | null | undefined): boolean {
  return typeof kind === "string" && AISLE_KINDS.includes(kind.trim());
}

const RECIPE_SELECT = {
  slug: true,
  title: true,
  summary: true,
  tag: true,
  minutes: true,
  serves: true,
  difficulty: true,
  imageUrl: true,
  featured: true,
  steps: true,
  ingredients: {
    select: { name: true, amount: true, productId: true, qty: true },
    orderBy: [{ sortOrder: "asc" as const }, { id: "asc" as const }],
  },
};

/** A store's recipes in their order, at most 60. */
export const storeRecipes = cache(async (storeId: string): Promise<RecipeRow[]> =>
  prisma.storeRecipe.findMany({
    where: { storeId },
    select: RECIPE_SELECT,
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }, { id: "asc" }],
    take: 60,
  }),
);

const RECIPE_SLUG = /^[a-z0-9]+(?:-[a-z0-9]+){0,15}$/;

/** One recipe by its slug, or null. */
export async function storeRecipe(storeId: string, slug: string): Promise<RecipeRow | null> {
  if (slug.length > 80 || !RECIPE_SLUG.test(slug)) return null;
  return prisma.storeRecipe.findUnique({ where: { storeId_slug: { storeId, slug } }, select: RECIPE_SELECT });
}
