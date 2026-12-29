// Kgosi — /cart page surface. Ported from CartPage in
// designs/components/conversion.jsx, re-bound to the shared CartProvider so the
// page + drawer share one server-authoritative cart. Mobile-first: items first,
// summary stacks below, checkout CTA sticky to the bottom on phones; at 720px it
// becomes items (1fr) | summary (340px). The CartDrawer is mounted here too so
// the slide-over is exercisable from this route.
"use client";

import { useRouter } from "next/navigation";
import { Kicker, SMButton } from "@/components/ui";
import { useCart } from "./CartProvider";
import { CartLineItem } from "./CartLineItem";
import { OrderSummary, CheckoutCta } from "./OrderSummary";
import { CartDrawer } from "./CartDrawer";
import styles from "./Cart.module.css";
import { FREE_SHIP_THRESHOLD } from "@/lib/cart-client";

/** Inlined PageHead (the prototype's account.jsx helper — no shared component
 *  exists yet; copy is verbatim for the empty + filled headings). */
export function PageHead({ kicker, title }: { kicker: string; title: string }) {
  return (
    <section style={{ padding: "48px var(--gutter) 0" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <Kicker style={{ display: "block", marginBottom: 14 }}>{kicker}</Kicker>
        <h1
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "clamp(40px, 6vw, 64px)",
            color: "var(--fg-heading)",
            margin: 0,
            lineHeight: 0.95,
          }}
        >
          {title}
        </h1>
      </div>
    </section>
  );
}

/** withDrawer: false where the page's shell already mounts the drawer. */
export function CartPageView({ withDrawer = true }: { withDrawer?: boolean } = {}) {
  const { cart, loading, busy, error, setQty, remove, meta = {} } = useCart();
  const router = useRouter();
  const goCheckout = () => router.push(meta.checkoutHref ?? "/checkout");
  const goShop = () => router.push(meta.shopHref ?? "/shop");
  const cents = !!meta.cents;

  const { lines } = cart;
  const count = lines.length;

  // First load — keep the frame stable, avoid flashing the empty state.
  if (loading) {
    return (
      <main>
        <PageHead kicker="Bag" title="Your bag" />
        <section className={styles.section}>
          <Kicker style={{ display: "block" }}>Loading your bag…</Kicker>
        </section>
        {withDrawer ? <CartDrawer /> : null}
      </main>
    );
  }

  if (count === 0) {
    return (
      <main>
        <PageHead kicker="Bag" title="Your bag is empty" />
        <section className={styles.section}>
          <SMButton variant="solid" size="lg" iconAfter="arrow_forward" onClick={goShop}>
            Shop the collection
          </SMButton>
        </section>
        {withDrawer ? <CartDrawer /> : null}
      </main>
    );
  }

  return (
    <main>
      <PageHead kicker={`Bag — ${count} item${count > 1 ? "s" : ""}`} title="Your bag" />
      <section className={styles.section}>
        {error && (
          <div style={{ marginBottom: 16 }}>
            <Kicker color="var(--primary)">{error}</Kicker>
          </div>
        )}
        <div className={styles.layout}>
          <div className={styles.items}>
            {lines.map((line) => (
              <CartLineItem
                key={line.id}
                line={line}
                disabled={busy}
                onQty={setQty}
                onRemove={remove}
                cents={cents}
                maxQty={meta.maxQtyFor?.(line.id)}
              />
            ))}
          </div>

          <div>
            <OrderSummary
              cart={cart}
              withCta={false}
              onCheckout={goCheckout}
              cents={cents}
              freeShipThreshold={meta.freeShipThreshold === undefined ? FREE_SHIP_THRESHOLD : meta.freeShipThreshold}
              note={meta.summaryNote}
              freeDeliveryLine={meta.freeDeliveryLine}
            />
            {/* Mobile: the checkout CTA sticks to the bottom of the viewport.
                On desktop (>=720px) Cart.module.css un-sticks this bar. */}
            <div className={styles.summaryCta}>
              <CheckoutCta onCheckout={goCheckout} />
            </div>
          </div>
        </div>
      </section>
      {withDrawer ? <CartDrawer /> : null}
    </main>
  );
}

export default CartPageView;
