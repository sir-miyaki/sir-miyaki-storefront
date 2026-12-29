"use client";
// GN-recipe's "Add N items to bag · R…" button: puts every ingredient the
// shop has in stock in the bag (useCart), at the recipe's quantity, then opens
// the bag. Sold-out and not-sold ingredients stay off it.
import { useRouter } from "next/navigation";
import { SMIcon } from "@/components/ui/SMIcon";
import { MAX_QTY, type CartLine } from "@/lib/shop/cart";
import { useCart } from "../useCart";
import styles from "./Recipes.module.css";

export interface BagItem {
  productId: string;
  size: string;
  qty: number;
  /** How many the shop has now. */
  max: number;
}

/** The cart after adding the items: same product and size adds up, never past stock or 20. */
export function withRecipe(lines: CartLine[], items: BagItem[]): CartLine[] {
  const next = lines.map((l) => ({ ...l }));
  for (const it of items) {
    const cap = Math.max(1, Math.min(MAX_QTY, it.max));
    const found = next.find((l) => l.productId === it.productId && l.size === it.size);
    if (found) found.qty = Math.min(cap, Math.max(found.qty, 0) + it.qty);
    else next.push({ productId: it.productId, size: it.size, qty: Math.min(cap, it.qty) });
  }
  return next;
}

export function AddRecipeToBag({ slug, items, label }: { slug: string; items: BagItem[]; label: string }) {
  const router = useRouter();
  const { lines, ready, save } = useCart(slug);
  return (
    <button
      type="button"
      className={styles.bag}
      disabled={!ready}
      onClick={() => {
        save(withRecipe(lines, items));
        router.push(`/${slug}/cart`);
      }}
    >
      <SMIcon name="shopping_bag" size={16} />
      {label}
    </button>
  );
}
