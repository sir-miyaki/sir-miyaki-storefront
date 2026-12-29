// GN-recipe (canvas 2): one recipe, its ingredients (linked to the shop's
// products, sold out or not sold here), the add-to-bag button, the method and
// more recipes.
import Link from "next/link";
import { Fragment } from "react";
import { SMIcon } from "@/components/ui/SMIcon";
import { bagButtonLabel, ingredientNote, recipeKicker, type IngredientView, type RecipeView } from "@/lib/shop/recipe-view";
import { formatRand } from "@/lib/plans";
import { AddRecipeToBag, type BagItem } from "./AddRecipeToBag";
import { RecipePhoto, recipeHref } from "./RecipeParts";
import styles from "./Recipes.module.css";

const ICONS: Record<IngredientView["state"], { name: string; fill: boolean }> = {
  in: { name: "check_box", fill: true },
  soldout: { name: "block", fill: false },
  notsold: { name: "check_box_outline_blank", fill: false },
};

function Ingredient({ ing }: { ing: IngredientView }) {
  const icon = ICONS[ing.state];
  return (
    <div className={styles.row} data-state={ing.state}>
      <SMIcon name={icon.name} size={20} fill={icon.fill} />
      <span className={styles.rowText}>
        <span className={styles.rowName}>
          {ing.href ? (
            <Link href={ing.href} prefetch={false} className={styles.rowLink}>
              {ing.name}
            </Link>
          ) : (
            ing.name
          )}
        </span>
        {ing.amount ? <span className={styles.rowAmount}>{ing.amount}</span> : null}
      </span>
      {ing.state === "in" ? <span className={styles.price}>{formatRand(ing.cents)}</span> : null}
      {ing.state === "soldout" ? <span className={styles.tagSoft}>Sold out</span> : null}
      {ing.state === "notsold" ? <span className={styles.notSold}>Not sold here</span> : null}
    </div>
  );
}

export function RecipeDetail({
  slug,
  recipe,
  more,
  stockOf,
}: {
  slug: string;
  recipe: RecipeView;
  more: RecipeView[];
  /** How many of each product (and size) the shop has now. */
  stockOf: (productId: string, size: string) => number;
}) {
  const facts = [`Serves ${recipe.serves}`, `${recipe.minutes} min`, recipe.difficulty].filter(Boolean);
  const note = ingredientNote(recipe);
  const items: BagItem[] = recipe.ingredients
    .filter((i) => i.state === "in" && i.productId)
    .map((i) => ({ productId: i.productId as string, size: i.size, qty: i.qty, max: stockOf(i.productId as string, i.size) }));
  return (
    <>
      <section className={styles.top}>
        <Link href={`/${slug}/recipes`} prefetch={false} className={styles.back}>
          <SMIcon name="arrow_back" size={14} /> Recipes
        </Link>
        <div className={styles.titleBox}>
          <span className={styles.titleKicker}>{recipeKicker(recipe)}</span>
          <h1 className={styles.h1Recipe}>{recipe.title}</h1>
          <div className={styles.facts}>
            {facts.map((f, i) => (
              <Fragment key={f}>
                {i > 0 ? <span className={styles.dot} /> : null}
                <span className={styles.k10}>{f}</span>
              </Fragment>
            ))}
          </div>
        </div>
      </section>
      <section className={styles.heroSec}>
        <RecipePhoto src={recipe.imageUrl} className={styles.heroPhoto} />
      </section>
      <section className={styles.bodySec}>
        {recipe.summary ? <p className={styles.intro}>{recipe.summary}</p> : null}
        <div className={styles.box}>
          <div className={styles.boxHead}>
            <span className={styles.k}>Ingredients</span>
            <span className={styles.k10}>{`Serves ${recipe.serves}`}</span>
          </div>
          {recipe.ingredients.map((ing, i) => (
            <Ingredient key={i} ing={ing} />
          ))}
          {note ? <p className={styles.note}>{note}</p> : null}
          {items.length > 0 ? <AddRecipeToBag slug={slug} items={items} label={bagButtonLabel(recipe)} /> : null}
        </div>
        {recipe.steps.length > 0 ? (
          <div>
            <span className={styles.methodKicker}>Method</span>
            <ol className={styles.method}>
              {recipe.steps.map((s, i) => (
                <li key={i}>{s}</li>
              ))}
            </ol>
          </div>
        ) : null}
      </section>
      {more.length > 0 ? (
        <section className={styles.moreSec}>
          <span className={styles.moreKicker}>More recipes</span>
          <div className={styles.moreGrid}>
            {more.map((r) => (
              <Link key={r.slug} href={recipeHref(slug, r.slug)} prefetch={false} className={styles.plain}>
                <RecipePhoto src={r.imageUrl} className={styles.morePhoto} />
                <span className={styles.moreKick}>{recipeKicker(r)}</span>
                <h3 className={styles.h3More}>{r.title}</h3>
              </Link>
            ))}
          </div>
        </section>
      ) : null}
    </>
  );
}
