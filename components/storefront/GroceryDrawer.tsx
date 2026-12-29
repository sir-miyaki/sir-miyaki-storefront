// GR-drawer (canvas 2, approved): the Grocery store's bag drawer, on the same
// cart (useCart) as every store. The free delivery band shows while the store
// has Free delivery from set and the bag is under it.
"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { SMIcon } from "@/components/ui";
import { useCart } from "@/app/cart/CartProvider";
import { formatRand } from "@/lib/plans";
import styles from "./GroceryDrawer.module.css";

export interface GroceryDrawerProps {
  /** The small line under each product's name, by product id (its aisle). */
  kickers: Record<string, string>;
  /** Orders worth this much or more get free delivery; null when never. */
  freeFromCents: number | null;
}

/** "R266 away from free delivery" and how far along the bar is (0–100), or
 *  null when there is no free delivery or the bag has reached it. */
export function freeDeliveryBand(subtotal: number, freeFromCents: number | null): { text: string; pct: number } | null {
  if (!freeFromCents || freeFromCents <= 0 || subtotal >= freeFromCents) return null;
  return { text: `${formatRand(freeFromCents - subtotal)} away from free delivery`, pct: Math.round((subtotal / freeFromCents) * 100) };
}

export function GroceryDrawer({ kickers, freeFromCents }: GroceryDrawerProps) {
  const { cart, drawerOpen, closeDrawer, setQty, remove, meta = {} } = useCart();
  const router = useRouter();
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!drawerOpen) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDrawer();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawerOpen, closeDrawer]);

  const go = (href: string) => {
    closeDrawer();
    router.push(href);
  };
  const { lines } = cart;
  const band = lines.length > 0 ? freeDeliveryBand(cart.subtotal, freeFromCents) : null;

  return (
    <>
      <div onClick={closeDrawer} className={`${styles.scrim} ${drawerOpen ? styles.scrimOpen : ""}`} aria-hidden="true" />
      <aside className={`${styles.drawer} ${drawerOpen ? styles.drawerOpen : ""}`} role="dialog" aria-modal="true" aria-label="Your bag" aria-hidden={!drawerOpen}>
        <div className={styles.top}>
          <h3 className={styles.h3}>
            Your bag <span className={`${styles.k} ${styles.count}`}>({lines.length})</span>
          </h3>
          <button ref={closeRef} type="button" className={styles.ib} onClick={closeDrawer} aria-label="Close bag">
            <SMIcon name="close" size={20} />
          </button>
        </div>
        {band ? (
          <div className={styles.free}>
            <span className={styles.k}>{band.text}</span>
            <div className={styles.bar} role="progressbar" aria-label="Progress toward free delivery" aria-valuemin={0} aria-valuemax={100} aria-valuenow={band.pct}>
              <div className={styles.fill} style={{ width: `${band.pct}%` }} />
            </div>
          </div>
        ) : null}
        <div className={styles.list}>
          {lines.length === 0 ? (
            <div className={styles.empty}>
              <SMIcon name="shopping_bag" size={40} color="var(--border-strong)" />
              <span className={styles.k}>Your bag is empty</span>
            </div>
          ) : (
            lines.map((it) => {
              const max = meta.maxQtyFor?.(it.id) ?? 9;
              return (
                <div key={it.id} className={styles.row}>
                  <span className={styles.thumb}>
                    {/* eslint-disable-next-line @next/next/no-img-element -- owner photos live on other hosts */}
                    <img src={it.image} alt="" className={styles.cover} loading="lazy" />
                  </span>
                  <div className={styles.text}>
                    <div className={styles.line}>
                      <span className={styles.nm}>{it.name}</span>
                      <span className={styles.pr}>{formatRand(it.price * it.qty)}</span>
                    </div>
                    {kickers[it.productId] ? <span className={`${styles.k} ${styles.small}`}>{kickers[it.productId]}</span> : null}
                    <div className={styles.ctrl}>
                      <span className={styles.stepper}>
                        <button type="button" className={styles.step} aria-label={`One fewer ${it.name}`} disabled={it.qty <= 1} onClick={() => setQty(it.id, it.qty - 1)}>
                          <SMIcon name="remove" size={16} />
                        </button>
                        <span className={`${styles.pr} ${styles.qty}`}>{it.qty}</span>
                        <button type="button" className={styles.step} aria-label={`One more ${it.name}`} disabled={it.qty >= max} onClick={() => setQty(it.id, it.qty + 1)}>
                          <SMIcon name="add" size={16} />
                        </button>
                      </span>
                      <button type="button" className={`${styles.k} ${styles.remove}`} onClick={() => remove(it.id)} aria-label={`Remove ${it.name}`}>
                        Remove
                      </button>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
        {lines.length > 0 ? (
          <div className={styles.foot}>
            <div className={styles.sub}>
              <span className={styles.k}>Subtotal</span>
              <span className={`${styles.pr} ${styles.total}`}>{formatRand(cart.subtotal)}</span>
            </div>
            <span className={styles.note}>Delivery is worked out at checkout.</span>
            <button type="button" className={`${styles.b} ${styles.volt} ${styles.lg}`} onClick={() => go(meta.checkoutHref ?? "/checkout")}>
              Checkout
              <SMIcon name="arrow_forward" size={16} />
            </button>
            <button type="button" className={`${styles.b} ${styles.out}`} onClick={() => go(meta.cartHref ?? "/cart")}>
              View bag
            </button>
          </div>
        ) : null}
      </aside>
    </>
  );
}

export default GroceryDrawer;
