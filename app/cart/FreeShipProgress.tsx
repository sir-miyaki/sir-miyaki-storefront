// Sir Miyaki — free-shipping progress bar toward R1500. Copy ported VERBATIM
// from the CartDrawer in designs/components/pdp.jsx. Progress is display-only,
// derived from the SERVER-authoritative subtotal; the actual shipping figure on
// the order summary still comes from the cart API response.
import { Kicker } from "@/components/ui";
import { FREE_SHIP_THRESHOLD } from "@/lib/cart-client";
import { formatZAR } from "@/lib/money";

export interface FreeShipProgressProps {
  subtotal: number;
}

export function FreeShipProgress({ subtotal }: FreeShipProgressProps) {
  const freeShip = subtotal >= FREE_SHIP_THRESHOLD;
  const remaining = Math.max(0, FREE_SHIP_THRESHOLD - subtotal);
  const pct = Math.min(100, (subtotal / FREE_SHIP_THRESHOLD) * 100);
  return (
    <div>
      <Kicker style={{ fontSize: 10, display: "block", marginBottom: 8 }}>
        {freeShip
          ? "You've unlocked free shipping"
          : `${formatZAR(remaining)} away from free shipping`}
      </Kicker>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={FREE_SHIP_THRESHOLD}
        aria-valuenow={Math.min(subtotal, FREE_SHIP_THRESHOLD)}
        aria-label="Progress toward free shipping"
        style={{
          height: 3,
          background: "var(--border-default)",
          borderRadius: 9999,
          overflow: "hidden",
        }}
      >
        <div
          style={{
            width: `${pct}%`,
            height: "100%",
            background: "var(--primary)",
            transition: "width 300ms cubic-bezier(0.4,0,0.2,1)",
          }}
        />
      </div>
    </div>
  );
}

export default FreeShipProgress;
