// Sir Miyaki — drop-phase helpers (spec 0011).
// Enforces the drop lifecycle server-side (BACKEND.md §3.3):
//   upcoming → live → soldout (archived, never restocked).
// A soldout/upcoming product cannot be purchased; a soldOut product (all sizes
// at 0) is also rejected. The PDP AddToCart button is drop-aware, mapping to
// one of: teaser / notify / live / soldout (designs/components/commerce.jsx).

export type DropStatus = "upcoming" | "live" | "soldout";
export type DropPhase = "teaser" | "notify" | "live" | "soldout";

/** Minimal product shape needed for phase decisions (subset of §1 Product). */
export interface PhaseProduct {
  soldOut?: boolean | null;
}

/** Minimal drop shape needed for phase decisions (subset of §1 Drop). */
export interface PhaseDrop {
  status: DropStatus;
  /** Countdown target (epoch ms or Date). Present → "teaser", else "notify". */
  target?: number | Date | null;
}

/**
 * Resolve the AddToCart phase for a product, considering its drop (if any).
 * - product sold out OR drop soldout                 → "soldout"
 * - drop upcoming with a countdown target            → "teaser" (locked, drops soon)
 * - drop upcoming without a target                   → "notify" (waitlist capture)
 * - otherwise (live drop, or core piece with no drop) → "live"
 */
export function phaseFor(product: PhaseProduct, drop?: PhaseDrop | null): DropPhase {
  if (product.soldOut) return "soldout";
  if (!drop) return "live";

  if (drop.status === "soldout") return "soldout";
  if (drop.status === "upcoming") {
    return drop.target != null ? "teaser" : "notify";
  }
  // drop.status === "live"
  return "live";
}

/**
 * Whether a product may be added to cart / purchased.
 * Rejects soldout and upcoming (teaser/notify) phases; allows only "live".
 * This is the server-side gate enforced on cart/checkout (BACKEND.md §2, §3.3).
 */
export function isPurchasable(product: PhaseProduct, drop?: PhaseDrop | null): boolean {
  return phaseFor(product, drop) === "live";
}
