// GR-wishlist (canvas 2, approved): the Grocery store's wishlist, in the small
// grid. The saved list is product ids in this browser (useStoreWishlist); the
// products, names and prices come from the server for this page.
"use client";

import Link from "next/link";
import { ProductCard, SMIcon } from "@/components/ui";
import { useStoreWishlist } from "./useStoreWishlist";
import { ProductGrid } from "./ProductGrid";
import type { GroceryCard } from "./GroceryPdp";
import styles from "./GroceryProduct.module.css";

export interface GroceryWishlistProps {
  slug: string;
  cards: GroceryCard[];
  shopHref: string;
}

export function GroceryWishlist({ slug, cards, shopHref }: GroceryWishlistProps) {
  const { ids, ready, remove } = useStoreWishlist(
    slug,
    cards.map((c) => c.item.id),
  );
  const byId = new Map(cards.map((c) => [c.item.id, c]));
  const list = ids.map((id) => byId.get(id)).filter((c): c is GroceryCard => !!c);
  return (
    <main>
      <section className={styles.mast}>
        <span className={styles.k}>
          Saved · {list.length} piece{list.length === 1 ? "" : "s"}
        </span>
        <h1 className={styles.h1}>Wishlist</h1>
      </section>
      <section className={styles.wishSec}>
        {!ready ? null : list.length === 0 ? (
          <div className={styles.empty}>
            <span className={styles.k}>Nothing saved yet</span>
            <Link href={shopHref} prefetch={false} className={`${styles.b} ${styles.out}`}>
              Browse the collection
            </Link>
          </div>
        ) : (
          <ProductGrid>
            {list.map((c) => (
              <div key={c.item.id} className={styles.wishItem}>
                <ProductCard product={c.item} href={c.href} size="compact" kicker={c.kicker} />
                <button type="button" className={styles.wishRemove} onClick={() => remove(c.item.id)} aria-label={`Remove ${c.item.name} from wishlist`}>
                  <SMIcon name="close" size={18} />
                </button>
              </div>
            ))}
          </ProductGrid>
        )}
      </section>
    </main>
  );
}

export default GroceryWishlist;
