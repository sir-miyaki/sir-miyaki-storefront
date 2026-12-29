// Kgosi — order summary card. Ported from the <aside> summary in
// designs/components/conversion.jsx (CartPage). Subtotal / shipping / total all
// come from the SERVER cart response — the client never recomputes money. The
// "Secure checkout" CTA is rendered separately so it can be hoisted into the
// mobile sticky bar (see CartPageView).
"use client";

import { Kicker, Price, SMButton } from "@/components/ui";
import { formatZAR } from "@/lib/money";
import { formatRand } from "@/lib/plans";
import { FREE_SHIP_THRESHOLD } from "@/lib/cart-client";
import { FreeShipProgress } from "./FreeShipProgress";
import { DeliveryLabel } from "@/components/storefront/DeliveryLabel";
import type { CartState } from "@/lib/cart-client";

export interface OrderSummaryProps {
  cart: CartState;
  /** When true, render the checkout CTA inline (desktop). When false the CTA is
   *  hoisted into the mobile sticky bar. */
  withCta?: boolean;
  onCheckout: () => void;
  /** Money is in cents (a Kgosi store's cart). */
  cents?: boolean;
  /** Free-shipping goal; null hides the bar. The shop's R1500 by default. */
  freeShipThreshold?: number | null;
  /** Small print under the summary. */
  note?: string;
  /** "Free on orders of R1,500 or more", under Delivery (a Kgosi store's free delivery). */
  freeDeliveryLine?: string;
}

export function CheckoutCta({ onCheckout }: { onCheckout: () => void }) {
  return (
    <SMButton variant="solid" full size="lg" iconAfter="lock" onClick={onCheckout}>
      Secure checkout
    </SMButton>
  );
}

export function OrderSummary({
  cart,
  withCta = true,
  onCheckout,
  cents = false,
  freeShipThreshold = FREE_SHIP_THRESHOLD,
  note = "Shopify checkout · PayFast · The Courier Guy",
  freeDeliveryLine,
}: OrderSummaryProps) {
  const format = cents ? formatRand : formatZAR;
  // A Kgosi store's bag (cents) follows GR-cart, approved 28 Dec: "Order
  // summary" and "Delivery". The original shop keeps "Summary" and "Shipping".
  const deliveryName = cents ? "Delivery" : "Shipping";
  const rows: Array<[string, number]> = [
    ["Subtotal", cart.subtotal],
    [deliveryName, cart.shipping],
  ];
  return (
    <aside
      style={{
        padding: "24px 22px",
        border: "1px solid var(--border-default)",
        borderRadius: "var(--radius-md)",
      }}
    >
      <Kicker style={{ display: "block", marginBottom: 18 }}>{cents ? "Order summary" : "Summary"}</Kicker>

      {freeShipThreshold === null ? null : (
        <div style={{ marginBottom: 18 }}>
          <FreeShipProgress subtotal={cart.subtotal} threshold={freeShipThreshold} cents={cents} />
        </div>
      )}

      {rows.map(([k, v]) => (
        <div
          key={k}
          style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}
        >
          <DeliveryLabel label={k} rule={k === deliveryName ? freeDeliveryLine : undefined} />
          <span
            style={{ fontFamily: "var(--font-mono)", fontSize: 13, color: "var(--fg-heading)" }}
          >
            {v === 0 ? "Free" : format(v)}
          </span>
        </div>
      ))}

      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          padding: "16px 0",
          marginTop: 6,
          borderTop: "1px solid var(--border-default)",
        }}
      >
        <span
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: 15,
            fontWeight: 700,
            color: "var(--fg-heading)",
          }}
        >
          Total
        </span>
        <Price amount={cart.total} size={18} cents={cents} />
      </div>

      {withCta && (
        <div style={{ marginTop: 8 }}>
          <CheckoutCta onCheckout={onCheckout} />
        </div>
      )}

      <Kicker style={{ fontSize: 9, textAlign: "center", display: "block", marginTop: 12 }}>
        {note}
      </Kicker>
    </aside>
  );
}

export default OrderSummary;
