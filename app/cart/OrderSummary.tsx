// Sir Miyaki — order summary card. Ported from the <aside> summary in
// designs/components/conversion.jsx (CartPage). Subtotal / shipping / total all
// come from the SERVER cart response — the client never recomputes money. The
// "Secure checkout" CTA is rendered separately so it can be hoisted into the
// mobile sticky bar (see CartPageView).
"use client";

import { Kicker, Price, SMButton } from "@/components/ui";
import { formatZAR } from "@/lib/money";
import { FreeShipProgress } from "./FreeShipProgress";
import type { CartState } from "@/lib/cart-client";

export interface OrderSummaryProps {
  cart: CartState;
  /** When true, render the checkout CTA inline (desktop). When false the CTA is
   *  hoisted into the mobile sticky bar. */
  withCta?: boolean;
  onCheckout: () => void;
}

export function CheckoutCta({ onCheckout }: { onCheckout: () => void }) {
  return (
    <SMButton variant="solid" full size="lg" iconAfter="lock" onClick={onCheckout}>
      Secure checkout
    </SMButton>
  );
}

export function OrderSummary({ cart, withCta = true, onCheckout }: OrderSummaryProps) {
  const rows: Array<[string, number]> = [
    ["Subtotal", cart.subtotal],
    ["Shipping", cart.shipping],
  ];
  return (
    <aside
      style={{
        padding: "24px 22px",
        border: "1px solid var(--border-default)",
        borderRadius: "var(--radius-md)",
      }}
    >
      <Kicker style={{ display: "block", marginBottom: 18 }}>Summary</Kicker>

      <div style={{ marginBottom: 18 }}>
        <FreeShipProgress subtotal={cart.subtotal} />
      </div>

      {rows.map(([k, v]) => (
        <div
          key={k}
          style={{ display: "flex", justifyContent: "space-between", marginBottom: 12 }}
        >
          <span style={{ fontFamily: "var(--font-sans)", fontSize: 13, color: "var(--fg-body)" }}>
            {k}
          </span>
          <span
            style={{ fontFamily: "var(--font-mono)", fontSize: 13, color: "var(--fg-heading)" }}
          >
            {v === 0 ? "Free" : formatZAR(v)}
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
        <Price amount={cart.total} size={18} />
      </div>

      {withCta && (
        <div style={{ marginTop: 8 }}>
          <CheckoutCta onCheckout={onCheckout} />
        </div>
      )}

      <Kicker style={{ fontSize: 9, textAlign: "center", display: "block", marginTop: 12 }}>
        Shopify checkout · PayFast · The Courier Guy
      </Kicker>
    </aside>
  );
}

export default OrderSummary;
