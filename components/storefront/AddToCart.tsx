"use client";
import { useState } from "react";
import { addToCart, MAX_QTY } from "@/lib/shop/cart";
import styles from "./storefront.module.css";

export function AddToCart({ slug, productId, stock }: { slug: string; productId: string; stock: number }) {
  const max = Math.max(0, Math.min(MAX_QTY, stock));
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);

  if (max === 0) {
    return (
      <p className={styles.status} role="status">
        Sold out for now.
      </p>
    );
  }

  return (
    <div>
      <div className={styles.buyRow}>
        <div className={styles.stepper} role="group" aria-label="Quantity">
          <button
            type="button"
            className={styles.stepBtn}
            onClick={() => setQty((q) => Math.max(1, q - 1))}
            disabled={qty <= 1}
            aria-label="One less"
          >
            −
          </button>
          <span className={styles.stepValue} aria-live="polite">
            {qty}
          </span>
          <button
            type="button"
            className={styles.stepBtn}
            onClick={() => setQty((q) => Math.min(max, q + 1))}
            disabled={qty >= max}
            aria-label="One more"
          >
            +
          </button>
        </div>
        <button
          type="button"
          className={styles.btnPrimary}
          onClick={() => {
            addToCart(slug, productId, qty, max);
            setAdded(true);
          }}
        >
          Add to cart
        </button>
      </div>
      <p className={styles.status} role="status">
        {added ? (
          <>
            Added to your cart. <a href={`/${slug}/cart`}>View cart</a>
          </>
        ) : null}
      </p>
    </div>
  );
}
