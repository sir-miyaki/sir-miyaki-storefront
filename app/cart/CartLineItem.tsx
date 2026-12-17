// Kgosi — a single cart line. Ported from the CartPage row in
// designs/components/conversion.jsx: thumb, name, size, QuantityStepper, line
// price, remove. Edits route through the provider (server recompute). The line
// price = unit price × qty (display-only; the server owns subtotal/total).
"use client";

import { Price, Kicker, QuantityStepper } from "@/components/ui";
import type { CartLine } from "@/lib/cart-client";

export interface CartLineItemProps {
  line: CartLine;
  disabled?: boolean;
  onQty: (lineId: string, qty: number) => void;
  onRemove: (lineId: string) => void;
  /** Money is in cents (a Kgosi store's cart). */
  cents?: boolean;
  /** Largest quantity for this line. */
  maxQty?: number;
}

export function CartLineItem({ line, disabled = false, onQty, onRemove, cents = false, maxQty }: CartLineItemProps) {
  return (
    <div
      style={{
        display: "flex",
        gap: 20,
        padding: "22px 0",
        borderBottom: "1px solid var(--border-default)",
        opacity: disabled ? 0.6 : 1,
        transition: "opacity 150ms",
      }}
    >
      <div
        style={{
          width: 96,
          aspectRatio: "3 / 4",
          borderRadius: "var(--radius-md)",
          overflow: "hidden",
          background: "var(--bg-raised)",
          flexShrink: 0,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={line.image}
          alt={line.name}
          style={{ width: "100%", height: "100%", objectFit: "cover" }}
        />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div
              style={{
                fontFamily: "var(--font-sans)",
                fontSize: 15,
                fontWeight: 600,
                color: "var(--fg-heading)",
              }}
            >
              {line.name}
            </div>
            {line.size ? (
              <Kicker style={{ fontSize: 10, display: "block", marginTop: 4 }}>
                Size {line.size}
              </Kicker>
            ) : null}
          </div>
          <Price amount={line.price * line.qty} size={15} cents={cents} />
        </div>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: 16,
          }}
        >
          <QuantityStepper
            value={line.qty}
            max={maxQty}
            onChange={(v) => onQty(line.id, v)}
          />
          <button
            type="button"
            onClick={() => onRemove(line.id)}
            disabled={disabled}
            aria-label={line.size ? `Remove ${line.name}, size ${line.size}` : `Remove ${line.name}`}
            style={{
              minHeight: 44,
              padding: "0 4px",
              background: "transparent",
              border: 0,
              color: "var(--fg-muted)",
              cursor: disabled ? "not-allowed" : "pointer",
              fontFamily: "var(--font-mono)",
              fontSize: 11,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            Remove
          </button>
        </div>
      </div>
    </div>
  );
}

export default CartLineItem;
