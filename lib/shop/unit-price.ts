// The price per kilo or litre shown beside a Grocery product's price
// (GA-product "R180/kg", GR-wishlist "Fruit · R180/kg"). A product the owner
// sells by the kilo or litre (StoreProduct.soldBy) shows it, worked out from
// the pack size written in its name or description, like "Potatoes (7 kg)" or
// "250 g punnet". No pack size, or one in the wrong measure, shows no line.
// Pure: safe to import from client components.
import { formatRand } from "@/lib/plans";

const PACK = /(\d{1,5}(?:[.,]\d{1,3})?)\s*(kg|g|ml|l)\b/i;

/** The pack size in kilos or litres, or null when none is written. */
export function packAmount(text: string, soldBy: "kilo" | "litre"): number | null {
  const m = PACK.exec(text);
  if (!m) return null;
  const n = Number(m[1].replace(",", "."));
  const unit = m[2].toLowerCase();
  if (!(n > 0)) return null;
  if (soldBy === "kilo") return unit === "kg" ? n : unit === "g" ? n / 1000 : null;
  return unit === "l" ? n : unit === "ml" ? n / 1000 : null;
}

/** "R180/kg" or "R258/litre", or null when the product has no such line. */
export function unitPriceLine(p: { priceCents: number; soldBy: string; name: string; description: string }): string | null {
  if (p.soldBy !== "kilo" && p.soldBy !== "litre") return null;
  const amount = packAmount(p.name, p.soldBy) ?? packAmount(p.description, p.soldBy);
  if (amount === null) return null;
  return `${formatRand(Math.round(p.priceCents / amount))}/${p.soldBy === "kilo" ? "kg" : "litre"}`;
}
