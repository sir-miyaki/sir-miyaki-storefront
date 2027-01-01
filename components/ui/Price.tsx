// Kgosi — ZAR price, mono numerals, optional strikethrough sale.
// Ported from designs/components/commerce.jsx. Formatting reuses the shared
// money helper (lib/money.ts, spec 0011) so amounts render identically to the
// backend (BACKEND.md §3.1 — R{n.toLocaleString("en-ZA")}).
import { formatZAR } from "@/lib/money";
import { formatRand } from "@/lib/plans";

export interface PriceProps {
  amount: number;
  compareAt?: number;
  size?: number;
  muted?: boolean;
  /** Amounts are in cents (a Kgosi store's prices), shown as R1,250 or R12.50. */
  cents?: boolean;
  /** TY-home's order (step 16, Kids' toys): the was-price first, 1px smaller
   *  than the price, muted, then the price, 6px apart. */
  wasFirst?: boolean;
}

export function Price({ amount, compareAt, size = 14, muted = false, cents = false, wasFirst = false }: PriceProps) {
  const format = cents ? formatRand : formatZAR;
  const onSale = typeof compareAt === "number" && compareAt > amount;
  if (wasFirst) {
    return (
      <span style={{ display: "inline-flex", alignItems: "baseline", gap: 6, fontFamily: "var(--font-mono)" }}>
        {onSale && (
          <span data-was="" style={{ fontSize: size - 1, fontWeight: 400, color: "var(--fg-muted)", textDecoration: "line-through" }}>
            {format(compareAt as number)}
          </span>
        )}
        <span style={{ fontSize: size, color: muted ? "var(--fg-muted)" : "var(--fg-heading)", fontWeight: 500, letterSpacing: "-0.01em" }}>{format(amount)}</span>
      </span>
    );
  }
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "baseline",
        gap: 8,
        fontFamily: "var(--font-mono)",
      }}
    >
      <span
        style={{
          fontSize: size,
          color: muted ? "var(--fg-muted)" : "var(--fg-heading)",
          fontWeight: 500,
          letterSpacing: "-0.01em",
        }}
      >
        {format(amount)}
      </span>
      {onSale && (
        <span
          style={{
            fontSize: size - 2,
            color: "var(--fg-muted)",
            textDecoration: "line-through",
            opacity: 0.7,
          }}
        >
          {format(compareAt as number)}
        </span>
      )}
    </span>
  );
}

export default Price;
