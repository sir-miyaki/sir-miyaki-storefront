"use client";
import { formatRand } from "@/lib/plans";
import { MAX_QTY } from "@/lib/shop/cart";
import type { PublicProduct } from "@/lib/shop/store";
import { Price } from "./Price";
import { ProductTile } from "./ProductTile";
import { useCart } from "./useCart";
import styles from "./storefront.module.css";

export function CartView({
  slug,
  products,
  deliveryCents,
  canCheckout,
}: {
  slug: string;
  products: PublicProduct[];
  deliveryCents: number;
  canCheckout: boolean;
}) {
  const { lines, ready, save } = useCart(slug);
  const byId = new Map(products.map((p) => [p.id, p]));
  const known = lines.filter((l) => byId.has(l.productId));
  const missing = lines.length - known.length;

  if (!ready) return <p className={styles.muted}>Loading your cart…</p>;
  if (known.length === 0) {
    return (
      <div>
        <p>Your cart is empty.</p>
        <a className={styles.btnPrimary} href={`/${slug}`}>
          Keep shopping
        </a>
      </div>
    );
  }

  const setQty = (productId: string, qty: number) =>
    save(lines.map((l) => (l.productId === productId ? { ...l, qty } : l)).filter((l) => l.qty > 0));
  const subtotal = known.reduce((sum, l) => sum + byId.get(l.productId)!.priceCents * l.qty, 0);
  const problems = known.filter((l) => byId.get(l.productId)!.stock < l.qty);

  return (
    <div>
      {missing > 0 ? (
        <p className={styles.notice} role="status">
          {missing === 1 ? "One item" : `${missing} items`} in your cart {missing === 1 ? "is" : "are"} no longer
          available.{" "}
          <button type="button" className={styles.btn} onClick={() => save(known)}>
            Remove
          </button>
        </p>
      ) : null}
      <ul className={styles.cartLines}>
        {known.map((line) => {
          const p = byId.get(line.productId)!;
          const max = Math.max(1, Math.min(MAX_QTY, p.stock));
          return (
            <li key={line.productId} className={styles.cartLine}>
              <a href={`/${slug}/p/${encodeURIComponent(p.slug)}`} className={styles.cartThumb} tabIndex={-1} aria-hidden="true">
                <ProductTile name={p.name} imageUrl={p.imageUrl} />
              </a>
              <div>
                <a href={`/${slug}/p/${encodeURIComponent(p.slug)}`} className={styles.cardName}>
                  {p.name}
                </a>
                <div>
                  <Price priceCents={p.priceCents} compareAtCents={p.compareAtCents} />
                </div>
                {p.stock <= 0 ? (
                  <p className={styles.fieldError}>Sold out. Please remove it to check out.</p>
                ) : p.stock < line.qty ? (
                  <p className={styles.fieldError}>Only {p.stock} left.</p>
                ) : null}
                <div className={styles.cartControls}>
                  <div className={styles.stepper} role="group" aria-label={`Quantity of ${p.name}`}>
                    <button
                      type="button"
                      className={styles.stepBtn}
                      onClick={() => setQty(line.productId, line.qty - 1)}
                      disabled={line.qty <= 1}
                      aria-label="One less"
                    >
                      −
                    </button>
                    <span className={styles.stepValue}>{line.qty}</span>
                    <button
                      type="button"
                      className={styles.stepBtn}
                      onClick={() => setQty(line.productId, Math.min(max, line.qty + 1))}
                      disabled={line.qty >= max}
                      aria-label="One more"
                    >
                      +
                    </button>
                  </div>
                  <button type="button" className={styles.btn} onClick={() => setQty(line.productId, 0)}>
                    Remove
                  </button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      <dl className={styles.totals}>
        <dt>Subtotal</dt>
        <dd>{formatRand(subtotal)}</dd>
        <dt>Delivery</dt>
        <dd>{deliveryCents > 0 ? formatRand(deliveryCents) : "Free"}</dd>
        <dt className={styles.totalRow}>Total</dt>
        <dd className={styles.totalRow}>{formatRand(subtotal + deliveryCents)}</dd>
      </dl>
      {canCheckout ? (
        problems.length > 0 ? (
          <button type="button" className={styles.btnPrimary} disabled>
            Checkout
          </button>
        ) : (
          <a className={styles.btnPrimary} href={`/${slug}/checkout`}>
            Checkout
          </a>
        )
      ) : (
        <p className={styles.notice}>This store isn&apos;t taking orders yet.</p>
      )}
    </div>
  );
}
