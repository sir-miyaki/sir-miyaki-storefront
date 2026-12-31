// One aisle of a Grocery store (step 6, design GA-aisle, approved, computer
// and phone): the breadcrumb, "Aisle · 5 items", the aisle's name, its
// sub-aisle chips with counts, Sort and Filter, and the small grid.
import Link from "next/link";
import { groupWords } from "@/lib/shop/wording";
import { aislesHref, aisleTileCount, itemCount, shelfBase, subChips, type GroceryAisle, type GroceryItem } from "@/lib/shop/grocery";
import { ChipLinks } from "./GroceryParts";
import { AisleListing, type ShelfToolbar } from "./AisleListing";
import styles from "./Grocery.module.css";
import shelf from "./Shelf.module.css";
import { ShelfBox } from "./ShelfBox";

export interface GroceryAisleProps {
  slug: string;
  isDemo: boolean;
  aisle: GroceryAisle;
  /** Every product of the store; the page picks this aisle's. */
  items: GroceryItem[];
  /** The chosen sub-aisle's id, or null for All. */
  sub: string | null;
  /** A Categories store's kind and toolbar (step 16, HD-shop); Grocery's by default. */
  kind?: string;
  toolbar?: ShelfToolbar;
  /** PT-shop's note box over the toolbar. */
  box?: { icon: string; title: string; text: string } | null;
}

export function GroceryAisle({ slug, isDemo, aisle, items, sub, kind = "Grocery", toolbar, box = null }: GroceryAisleProps) {
  const words = groupWords(kind);
  const base = shelfBase(kind);
  const inAisle = items.filter((i) => i.aisleId === aisle.id);
  const shown = sub ? inAisle.filter((i) => i.subId === sub) : inAisle;
  return (
    <main>
      <section className={styles.crumbs}>
        <span className={styles.kick10}>
          <Link href={aislesHref(slug, base)} prefetch={false}>
            {words.plural}
          </Link>{" "}
          / {aisle.name}
        </span>
      </section>
      <section className={base === "aisles" ? styles.aisleHead : shelf.groupHead}>
        <span className={styles.mastKick}>
          {words.kicker} · {itemCount(inAisle.length)}
        </span>
        <h1 className={styles.h1}>{aisle.name}</h1>
        {aisle.subs.length > 0 ? <ChipLinks chips={subChips(slug, aisle, items, sub, base)} className={styles.aisleChips} pages /> : null}
      </section>
      {box ? (
        <section className={shelf.boxWrap}>
          <ShelfBox icon={box.icon} title={box.title}>
            {box.text}
          </ShelfBox>
        </section>
      ) : null}
      <section className={styles.aisleBody}>
        {inAisle.length === 0 ? (
          <div className={styles.empty}>
            <span className={styles.kick}>{aisleTileCount(0, isDemo)}</span>
          </div>
        ) : (
          <AisleListing slug={slug} items={shown} toolbar={toolbar} />
        )}
      </section>
    </main>
  );
}
