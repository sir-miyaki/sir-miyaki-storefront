// The price per kilo line on a Grocery store's product cards (step 6, designs
// GA-home, GA-aisle and GA-search, approved): "R180/kg", "R258/litre",
// "about 3 kg", "R4.94 each" or "each". Worked out from what the product sells
// by (soldBy, set on CT-product) and how much one buys (unitAmount: grams by
// the kilo, millilitres by the litre, how many in the pack each). Pure and
// client-safe.
import { formatRand } from "@/lib/plans";

export interface UnitFields {
  priceCents: number;
  soldBy: string;
  unitAmount: number | null;
  unitApprox: boolean;
}

/** The most a unit amount may be: 1,000 kg, 1,000 litres or 1,000,000 in a pack. */
export const MAX_UNIT_AMOUNT = 1_000_000;

/** A whole amount in thousandths as a short number: 3000 → "3", 2500 → "2.5", 250 → "0.25". */
export function thousandths(n: number): string {
  return String(Math.round(n / 10) / 100);
}

const usable = (n: number | null): n is number => n !== null && Number.isInteger(n) && n > 0 && n <= MAX_UNIT_AMOUNT;

/** The line after the sub-aisle on a card, or null when there is nothing to say. */
export function unitLine(p: UnitFields): string | null {
  const amount = usable(p.unitAmount) ? p.unitAmount : null;
  if (p.soldBy === "kilo" || p.soldBy === "litre") {
    if (amount === null) return null;
    const kilo = p.soldBy === "kilo";
    if (p.unitApprox) {
      const n = thousandths(amount);
      return kilo ? `about ${n} kg` : `about ${n} ${n === "1" ? "litre" : "litres"}`;
    }
    return `${formatRand(Math.round((p.priceCents * 1000) / amount))}/${kilo ? "kg" : "litre"}`;
  }
  if (amount !== null && amount > 1 && !p.unitApprox) return `${formatRand(Math.round(p.priceCents / amount))} each`;
  return "each";
}

/** The card's line under the name: "Fruit · R180/kg", or just "Pantry". */
export function cardKicker(group: string, unit: string | null): string {
  return unit ? `${group} · ${unit}` : group;
}

/** How much one buys, as GN-cart's bag line shows it: "250 g", "1.5 kg",
 *  "500 ml", "2 litres", or "about 3 kg". Null when sold each or not set. */
export function amountLabel(p: Pick<UnitFields, "soldBy" | "unitAmount" | "unitApprox">): string | null {
  if (p.soldBy !== "kilo" && p.soldBy !== "litre") return null;
  if (!usable(p.unitAmount)) return null;
  const kilo = p.soldBy === "kilo";
  const n = thousandths(p.unitAmount);
  if (p.unitApprox) return kilo ? `about ${n} kg` : `about ${n} ${n === "1" ? "litre" : "litres"}`;
  if (p.unitAmount < 1000) return `${p.unitAmount} ${kilo ? "g" : "ml"}`;
  return kilo ? `${n} kg` : `${n} ${n === "1" ? "litre" : "litres"}`;
}

/** The line under a bag row's name (GN-cart): "Fruit · 250 g · R180/kg",
 *  "Fruit · about 3 kg" or "Pantry · R27/kg". */
export function bagKicker(group: string, p: UnitFields): string {
  const amount = amountLabel(p);
  const unit = unitLine(p);
  const parts = [group];
  if (amount) parts.push(amount);
  // "about 3 kg" is already the amount; a plain "each" says nothing more.
  if (unit && unit !== amount && unit !== "each") parts.push(unit);
  return parts.join(" · ");
}
