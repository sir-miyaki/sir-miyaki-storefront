// Sir Miyaki — ZAR price, mono numerals, optional strikethrough sale.
// Ported from designs/components/commerce.jsx. Formatting reuses the shared
// money helper (lib/money.ts, spec 0011) so amounts render identically to the
// backend (BACKEND.md §3.1 — R{n.toLocaleString("en-ZA")}).
import { formatZAR } from "@/lib/money";

export interface PriceProps {
  amount: number;
  compareAt?: number;
  size?: number;
  muted?: boolean;
}

export function Price({ amount, compareAt, size = 14, muted = false }: PriceProps) {
  const onSale = typeof compareAt === "number" && compareAt > amount;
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
        {formatZAR(amount)}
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
          {formatZAR(compareAt as number)}
        </span>
      )}
    </span>
  );
}

export default Price;
