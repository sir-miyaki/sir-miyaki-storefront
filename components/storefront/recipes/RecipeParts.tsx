// Shared bits of GN-recipes and GN-recipe: the photo box (empty when a recipe
// has no photo) and a recipe's address.
import { safeImageSrc } from "@/lib/shop/theme";

export function recipeHref(storeSlug: string, recipeSlug: string): string {
  return `/${storeSlug}/recipes/${encodeURIComponent(recipeSlug)}`;
}

export function RecipePhoto({ src, className }: { src: string | null; className: string }) {
  const safe = safeImageSrc(src);
  return (
    <div className={className}>
      {/* eslint-disable-next-line @next/next/no-img-element -- owner photo URLs from any host, as the store home page does */}
      {safe ? <img src={safe} alt="" loading="lazy" referrerPolicy="no-referrer" /> : null}
    </div>
  );
}
