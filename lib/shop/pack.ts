// A pack's weight and its price per kg (step 16, PT-home, PT-shop, PT-product,
// PT-bag and PT-buyagain, approved): "R78.43 per kg" under a card, beside the
// price and in the bag, and "500 g" or "7 kg" for the pack. Worked out from
// the price the store has now and the pack's weight in grams, never sent by
// the browser. Pure and client-safe.
import { formatRand } from "@/lib/plans";

/** The heaviest pack the line is drawn for: 1,000 kg. */
export const MAX_PACK_GRAMS = 1_000_000;

const usable = (g: number | null | undefined): g is number => typeof g === "number" && Number.isInteger(g) && g > 0 && g <= MAX_PACK_GRAMS;

/** The price of a kg in cents, or null without a weight. */
export function perKgCents(priceCents: number, grams: number | null | undefined): number | null {
  return usable(grams) ? Math.round((priceCents * 1000) / grams) : null;
}

/** "R78.43 per kg" for a price and a weight in grams, or null without a weight. */
export function perKgLine(priceCents: number, grams: number | null | undefined): string | null {
  const kg = perKgCents(priceCents, grams);
  return kg === null ? null : `${formatRand(kg)} per kg`;
}

/** "500 g", "7 kg" or "1.5 kg", or null without a weight. */
export function packLabel(grams: number | null | undefined): string | null {
  if (!usable(grams)) return null;
  if (grams < 1000) return `${grams} g`;
  return `${Math.round(grams / 10) / 100} kg`;
}

/** PT-bag's line under a pack's name: "7 kg · R78.43 per kg", or null. */
export function packBagLine(priceCents: number, grams: number | null | undefined): string | null {
  const pack = packLabel(grams);
  const kg = perKgLine(priceCents, grams);
  return pack && kg ? `${pack} · ${kg}` : null;
}
