// Parts the Grocery shopper pages share (step 6, designs GA-home, GA-aisles
// and GA-aisle, approved): the aisle tiles, the chip row and the small grid of
// product cards with the price per kilo line.
import Link from "next/link";
import { ProductCard } from "@/components/ui/ProductCard";
import { SMIcon } from "@/components/ui/SMIcon";
import { isGroupIcon } from "@/lib/dashboard/aisle-words";
import { aisleHref, aisleTileCount, itemCount, type GroceryAisle, type GroceryChip, type GroceryItem, type ShelfBase } from "@/lib/shop/grocery";
import { productHref } from "@/lib/shop/view";
import { ProductGrid } from "./ProductGrid";
import styles from "./Grocery.module.css";
import shelf from "./Shelf.module.css";

/** A Categories tile's count: the demo's "in the demo" words show on a
 *  computer only; the phone drawings (HD-categories-p, PT-categories-p) end
 *  at "5 items" and "Empty". */
function CategoryCount({ n, isDemo }: { n: number; isDemo: boolean }) {
  if (!isDemo) return <>{aisleTileCount(n, false)}</>;
  return (
    <>
      {n > 0 ? itemCount(n) : "Empty"}
      <span className={shelf.demoWords}> in the demo</span>
    </>
  );
}

export interface AisleTilesProps {
  slug: string;
  aisles: GroceryAisle[];
  counts: Map<string, number>;
  isDemo: boolean;
  /** Where the tiles lead: /aisles (Grocery) or /categories (step 16). */
  base?: ShelfBase;
  /** The grid's class; Grocery's own by default. */
  className?: string;
}

/** A tile per aisle: the icon on the raised colour, the name and the count. */
export function AisleTiles({ slug, aisles, counts, isDemo, base = "aisles", className }: AisleTilesProps) {
  return (
    <div className={className ?? styles.tiles}>
      {aisles.map((a) => (
        <Link key={a.id} href={aisleHref(slug, a.id, null, base)} prefetch={false} className={styles.tile}>
          <span className={styles.tileArt}>
            <SMIcon name={isGroupIcon(a.icon) ? a.icon : "category"} size={40} />
          </span>
          <span className={styles.tileName}>{a.name}</span>
          <span className={styles.kick10}>
            {base === "categories" ? <CategoryCount n={counts.get(a.id) ?? 0} isDemo={isDemo} /> : aisleTileCount(counts.get(a.id) ?? 0, isDemo)}
          </span>
        </Link>
      ))}
    </div>
  );
}

/** A row of chips that are links; the chosen one is filled. With `pages` the
 *  chips are this page's own views, so the chosen one is marked current. */
export function ChipLinks({ chips, className, pages = false }: { chips: GroceryChip[]; className?: string; pages?: boolean }) {
  return (
    <div className={className ?? styles.chips}>
      {chips.map((c) => (
        <Link key={c.href + c.label} href={c.href} prefetch={false} className={c.on ? `${styles.chip} ${styles.chipOn}` : styles.chip} aria-current={pages && c.on ? "page" : undefined}>
          {c.label}
        </Link>
      ))}
    </div>
  );
}

/** The small grid of Grocery product cards: "Fruit · R180/kg" under each name. */
export function GroceryCards({ slug, items, wasFirst = false }: { slug: string; items: GroceryItem[]; wasFirst?: boolean }) {
  return (
    <ProductGrid>
      {items.map((p) => (
        <ProductCard key={p.id} product={p} size="compact" kicker={p.kicker} note={p.note} wasFirst={wasFirst} href={productHref(slug, p.slug)} />
      ))}
    </ProductGrid>
  );
}
