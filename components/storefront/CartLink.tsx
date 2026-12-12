"use client";
import { cartCount } from "@/lib/shop/cart";
import { useCart } from "./useCart";
import styles from "./storefront.module.css";

export function CartLink({ slug }: { slug: string }) {
  const { lines } = useCart(slug);
  const count = cartCount(lines);
  return (
    <a href={`/${slug}/cart`} className={styles.cartLink} aria-label={`Cart, ${count} ${count === 1 ? "item" : "items"}`}>
      <span aria-hidden="true">Cart</span>
      <span className={styles.count} aria-hidden="true">
        {count}
      </span>
    </a>
  );
}
