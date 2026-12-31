// A Grocery store's All aisles page (step 6, design GA-aisles, approved,
// computer and phone): the heading, its line and a tile per aisle.
import type { ReactNode } from "react";
import { groupWords } from "@/lib/shop/wording";
import { aisleCounts, shelfBase, type GroceryAisle, type GroceryItem } from "@/lib/shop/grocery";
import { AisleTiles } from "./GroceryParts";
import styles from "./Grocery.module.css";
import shelf from "./Shelf.module.css";

/** The line under the heading, as drawn. */
export const ALL_AISLES_LEAD = "Pick an aisle to see everything in it. In a real store each aisle shows how many products it has.";

/** The same line on a Categories store (HD-categories). */
export const ALL_CATEGORIES_LEAD = "Pick a category to see everything in it. In a real store each category shows how many products it has.";

export function GroceryAisles({ slug, isDemo, aisles, items, kind = "Grocery", top = null }: { slug: string; isDemo: boolean; aisles: GroceryAisle[]; items: GroceryItem[]; kind?: string; top?: ReactNode }) {
  const words = groupWords(kind);
  const base = shelfBase(kind);
  return (
    <main>
      {top}
      <section className={styles.masthead}>
        <span className={styles.mastKick}>Shop</span>
        <h1 className={styles.h1}>{words.all}</h1>
        <p className={styles.lead}>{base === "aisles" ? ALL_AISLES_LEAD : ALL_CATEGORIES_LEAD}</p>
      </section>
      <section className={styles.sec}>
        <AisleTiles slug={slug} aisles={aisles} counts={aisleCounts(items)} isDemo={isDemo} base={base} className={base === "aisles" ? undefined : shelf.tiles} />
      </section>
    </main>
  );
}
