// Sir Miyaki — inventory helpers (spec 0011).
// Stock is tracked per size/Variant (BACKEND.md §3.4). A product with every
// size at 0 is soldOut. Before confirming an order, re-validate each line's
// requested qty against current Variant.stock and reject/adjust if a size sold
// out mid-session. These helpers are the single source for that rule
// (reused by cart spec 0007 + checkout spec 0008).

/** Minimal variant shape needed for stock checks (subset of §1 Variant). */
export interface StockVariant {
  size: string;
  stock: number;
}

/** A requested cart line to validate against catalogue stock. */
export interface StockLine {
  /** Requested size — must match a Variant.size. */
  size: string;
  /** Requested quantity (>= 1). */
  qty: number;
}

export interface StockCheck {
  ok: boolean;
  /** Quantity that can actually be fulfilled (0..requested). */
  available: number;
  /** Requested quantity, echoed for convenience. */
  requested: number;
  /** Reason when not ok: the size doesn't exist, is sold out, or is short. */
  reason?: "no_variant" | "sold_out" | "insufficient";
}

/** True when every variant of a product is out of stock (→ product soldOut). */
export function isProductSoldOut(variants: ReadonlyArray<StockVariant>): boolean {
  if (variants.length === 0) return true;
  return variants.every((v) => v.stock <= 0);
}

/** Find the variant matching a line's size, or undefined. */
export function variantForSize(
  variants: ReadonlyArray<StockVariant>,
  size: string
): StockVariant | undefined {
  return variants.find((v) => v.size === size);
}

/**
 * Validate a single requested line against the product's variants.
 * Returns whether the full qty can be fulfilled, plus the available amount so
 * callers can adjust the line if a size went short mid-session.
 */
export function validateStock(
  line: StockLine,
  variants: ReadonlyArray<StockVariant>
): StockCheck {
  const requested = line.qty;
  const variant = variantForSize(variants, line.size);

  if (!variant) {
    return { ok: false, available: 0, requested, reason: "no_variant" };
  }
  if (variant.stock <= 0) {
    return { ok: false, available: 0, requested, reason: "sold_out" };
  }
  if (variant.stock < requested) {
    return { ok: false, available: variant.stock, requested, reason: "insufficient" };
  }
  return { ok: true, available: requested, requested };
}

/**
 * Compute the new stock for a variant after fulfilling `qty` units.
 * Pure helper — callers persist the result inside their order transaction.
 * Throws if the variant cannot cover the quantity (caller must validate first).
 */
export function decrementStock(currentStock: number, qty: number): number {
  if (qty < 0) throw new RangeError(`decrementStock: qty must be >= 0, got ${qty}`);
  if (qty > currentStock) {
    throw new RangeError(
      `decrementStock: cannot decrement ${qty} from stock of ${currentStock}`
    );
  }
  return currentStock - qty;
}
