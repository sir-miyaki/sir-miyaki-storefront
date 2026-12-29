// GN-recipes (canvas 2): "Cook this week", the filter chips, the featured
// recipe and the rest two across (one on a phone).
import Link from "next/link";
import { SMIcon } from "@/components/ui/SMIcon";
import { RECIPE_FILTERS, matchesFilter, recipeKicker, recipeShopLine, type RecipeFilter, type RecipeView } from "@/lib/shop/recipe-view";
import { RecipePhoto, recipeHref } from "./RecipeParts";
import styles from "./Recipes.module.css";

export function RecipeList({ slug, recipes, filter }: { slug: string; recipes: RecipeView[]; filter: RecipeFilter }) {
  const shown = recipes.filter((r) => matchesFilter(r, filter));
  const featured = shown.find((r) => r.featured) ?? null;
  const rest = shown.filter((r) => r !== featured);
  return (
    <>
      <section className={styles.head}>
        <div className={styles.headRow}>
          <div>
            <span className={styles.headKicker}>Recipes</span>
            <h1 className={styles.h1}>
              Cook
              <br />
              this week
            </h1>
          </div>
          <p className={styles.lead}>Recipes that use what’s in the shop this week. Add every ingredient to your bag in one tap.</p>
        </div>
        <nav className={styles.chips} aria-label="Filter recipes">
          {RECIPE_FILTERS.map((f) => (
            <Link
              key={f.value}
              href={f.value === "all" ? `/${slug}/recipes` : `/${slug}/recipes?show=${f.value}`}
              prefetch={false}
              className={styles.chip}
              aria-current={f.value === filter ? "page" : undefined}
            >
              {`${f.label} (${recipes.filter((r) => matchesFilter(r, f.value)).length})`}
            </Link>
          ))}
        </nav>
      </section>
      {featured ? (
        <section className={styles.featureSec}>
          <Link href={recipeHref(slug, featured.slug)} prefetch={false} className={styles.feature}>
            <RecipePhoto src={featured.imageUrl} className={styles.featurePhoto} />
            <div>
              <div className={styles.featureMeta}>
                <span className={styles.tagVolt}>Featured</span>
                <span className={styles.k}>{recipeKicker(featured)}</span>
              </div>
              <h2 className={styles.h2}>{featured.title}</h2>
              <p className={styles.body15}>{featured.summary}</p>
              <div className={styles.featureFoot}>
                <span className={styles.k10}>{recipeShopLine(featured)}</span>
                <SMIcon name="arrow_forward" size={16} />
              </div>
            </div>
          </Link>
        </section>
      ) : null}
      {rest.length > 0 ? (
        <section className={styles.listSec}>
          <div className={styles.list}>
            {rest.map((r) => (
              <Link key={r.slug} href={recipeHref(slug, r.slug)} prefetch={false} className={styles.card}>
                <RecipePhoto src={r.imageUrl} className={styles.cardPhoto} />
                <div className={styles.cardText}>
                  <span className={styles.cardKicker}>{recipeKicker(r)}</span>
                  <h3 className={styles.h3}>{r.title}</h3>
                  <p className={styles.cardSummary}>{r.summary}</p>
                  <span className={styles.k10}>{recipeShopLine(r)}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
