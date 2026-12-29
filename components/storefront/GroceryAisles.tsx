// A Grocery store's All aisles page (step 6, design GA-aisles, approved,
// computer and phone): the heading, its line and a tile per aisle.
import { groupWords } from "@/lib/shop/wording";
import { aisleCounts, type GroceryAisle, type GroceryItem } from "@/lib/shop/grocery";
import { AisleTiles } from "./GroceryParts";
import styles from "./Grocery.module.css";

/** The line under the heading, as drawn. */
export const ALL_AISLES_LEAD = "Pick an aisle to see everything in it. In a real store each aisle shows how many products it has.";

export function GroceryAisles({ slug, isDemo, aisles, items }: { slug: string; isDemo: boolean; aisles: GroceryAisle[]; items: GroceryItem[] }) {
  const words = groupWords("Grocery");
  return (
    <main>
      <section className={styles.masthead}>
        <span className={styles.mastKick}>Shop</span>
        <h1 className={styles.h1}>{words.all}</h1>
        <p className={styles.lead}>{ALL_AISLES_LEAD}</p>
      </section>
      <section className={styles.sec}>
        <AisleTiles slug={slug} aisles={aisles} counts={aisleCounts(items)} isDemo={isDemo} />
      </section>
    </main>
  );
}
