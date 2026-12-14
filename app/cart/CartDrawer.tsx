// Kgosi — cart drawer (right slide-over). Ported from the CartDrawer in
// designs/components/pdp.jsx, re-bound to the shared CartProvider so it mirrors
// the /cart page content. Totals are server-authoritative; the drawer only
// displays them. 420px / max 92vw, scrim + slide transition (Cart.module.css),
// honors prefers-reduced-motion.
"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { SMIcon, Kicker, Price, QuantityStepper, SMButton } from "@/components/ui";
import { useCart } from "./CartProvider";
import { FreeShipProgress } from "./FreeShipProgress";
import { FREE_SHIP_THRESHOLD } from "@/lib/cart-client";
import styles from "./Cart.module.css";

export function CartDrawer() {
  const { cart, drawerOpen, closeDrawer, setQty, remove, busy, meta = {} } = useCart();
  const cents = !!meta.cents;
  const threshold = meta.freeShipThreshold === undefined ? FREE_SHIP_THRESHOLD : meta.freeShipThreshold;
  const router = useRouter();
  const closeRef = useRef<HTMLButtonElement>(null);

  // Esc closes; focus the close button on open (lightweight a11y).
  useEffect(() => {
    if (!drawerOpen) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeDrawer();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [drawerOpen, closeDrawer]);

  const goCheckout = () => {
    closeDrawer();
    router.push(meta.checkoutHref ?? "/checkout");
  };
  const goCart = () => {
    closeDrawer();
    router.push(meta.cartHref ?? "/cart");
  };

  const { lines } = cart;

  return (
    <>
      <div
        onClick={closeDrawer}
        className={`${styles.scrim} ${drawerOpen ? styles.scrimOpen : ""}`}
        aria-hidden="true"
      />
      <aside
        className={`${styles.drawer} ${drawerOpen ? styles.drawerOpen : ""}`}
        role="dialog"
        aria-modal="true"
        aria-label="Your bag"
        aria-hidden={!drawerOpen}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "20px 22px",
            borderBottom: "1px solid var(--border-default)",
          }}
        >
          <h3
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 24,
              color: "var(--fg-heading)",
              margin: 0,
            }}
          >
            Your bag{" "}
            <span
              style={{ fontFamily: "var(--font-mono)", fontSize: 13, color: "var(--fg-muted)" }}
            >
              ({lines.length})
            </span>
          </h3>
          <button
            ref={closeRef}
            type="button"
            onClick={closeDrawer}
            aria-label="Close bag"
            style={{
              width: 44,
              height: 44,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              background: "transparent",
              border: "1px solid var(--border-default)",
              borderRadius: "var(--radius-sm)",
              color: "var(--fg-heading)",
              cursor: "pointer",
            }}
          >
            <SMIcon name="close" size={20} />
          </button>
        </div>

        {/* Free-ship progress */}
        {threshold === null ? null : (
          <div style={{ padding: "14px 22px", borderBottom: "1px solid var(--border-default)" }}>
            <FreeShipProgress subtotal={cart.subtotal} threshold={threshold} cents={cents} />
          </div>
        )}

        <div style={{ flex: 1, overflow: "auto", padding: "8px 22px" }}>
          {lines.length === 0 ? (
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                height: "100%",
                gap: 14,
                color: "var(--fg-muted)",
              }}
            >
              <SMIcon name="shopping_bag" size={40} color="var(--border-strong)" />
              <Kicker>Your bag is empty</Kicker>
            </div>
          ) : (
            lines.map((it) => (
              <div
                key={it.id}
                style={{
                  display: "flex",
                  gap: 14,
                  padding: "16px 0",
                  borderBottom: "1px solid var(--border-default)",
                  opacity: busy ? 0.6 : 1,
                  transition: "opacity 150ms",
                }}
              >
                <div
                  style={{
                    width: 72,
                    aspectRatio: "3/4",
                    borderRadius: "var(--radius-sm)",
                    overflow: "hidden",
                    background: "var(--bg-raised)",
                    flexShrink: 0,
                  }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={it.image}
                    alt={it.name}
                    style={{ width: "100%", height: "100%", objectFit: "cover" }}
                  />
                </div>
                <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                    <span
                      style={{
                        fontFamily: "var(--font-sans)",
                        fontSize: 13,
                        fontWeight: 600,
                        color: "var(--fg-heading)",
                      }}
                    >
                      {it.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => remove(it.id)}
                      disabled={busy}
                      aria-label={it.size ? `Remove ${it.name}, size ${it.size}` : `Remove ${it.name}`}
                      style={{
                        width: 44,
                        height: 44,
                        marginTop: -10,
                        marginRight: -10,
                        display: "inline-flex",
                        alignItems: "center",
                        justifyContent: "center",
                        background: "transparent",
                        border: 0,
                        color: "var(--fg-muted)",
                        cursor: busy ? "not-allowed" : "pointer",
                        padding: 0,
                      }}
                    >
                      <SMIcon name="close" size={15} />
                    </button>
                  </div>
                  {it.size ? <Kicker style={{ fontSize: 10 }}>Size {it.size}</Kicker> : null}
                  <div
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      marginTop: 2,
                    }}
                  >
                    <QuantityStepper value={it.qty} max={meta.maxQtyFor?.(it.id)} onChange={(v) => setQty(it.id, v)} />
                    <Price amount={it.price * it.qty} size={13} cents={cents} />
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {lines.length > 0 && (
          <div
            style={{
              padding: "20px 22px",
              borderTop: "1px solid var(--border-default)",
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
              <Kicker>Subtotal</Kicker>
              <Price amount={cart.subtotal} size={18} cents={cents} />
            </div>
            <SMButton variant="solid" full size="lg" iconAfter="arrow_forward" onClick={goCheckout}>
              Checkout
            </SMButton>
            <button
              type="button"
              onClick={goCart}
              style={{
                width: "100%",
                minHeight: 44,
                background: "transparent",
                border: 0,
                color: "var(--fg-muted)",
                cursor: "pointer",
                fontFamily: "var(--font-mono)",
                fontSize: 11,
                letterSpacing: "0.08em",
                textTransform: "uppercase",
                padding: "4px 0",
              }}
            >
              View full bag
            </button>
            <Kicker style={{ fontSize: 9, textAlign: "center", color: "var(--fg-muted)" }}>
              {meta.drawerNote ?? "Shipping & taxes calculated at checkout · Secure Shopify checkout"}
            </Kicker>
          </div>
        )}
      </aside>
    </>
  );
}

export default CartDrawer;
