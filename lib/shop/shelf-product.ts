// A Categories store's product page words (step 16, HD-product, approved):
// the Size and weight rows, the delivery box's title and the vase drawing's
// label. Pure and client-safe.
import { formatRand } from "@/lib/plans";

export interface SpecRow {
  label: string;
  value: string;
}

/** The most rows the Size and weight table draws. */
const MAX_SPECS = 8;

/** "Height|32 cm" rows to label and value; a row without both is left out. */
export function specRows(specs: readonly string[]): SpecRow[] {
  const out: SpecRow[] = [];
  for (const raw of specs) {
    const at = raw.indexOf("|");
    if (at <= 0) continue;
    const label = raw.slice(0, at).trim();
    const value = raw.slice(at + 1).trim();
    if (label && value) out.push({ label, value });
    if (out.length === MAX_SPECS) break;
  }
  return out;
}

/** The value of one row by its label ("Height"), or null. */
export function specValue(rows: readonly SpecRow[], label: string): string | null {
  return rows.find((r) => r.label === label)?.value ?? null;
}

/** HD-product's delivery box title: "Delivery R95, free over R1,500". */
export function deliveryBoxTitle(deliveryCents: number, freeFromCents: number | null): string {
  if (deliveryCents <= 0) return "Delivery is free";
  const fee = `Delivery ${formatRand(deliveryCents)}`;
  return freeFromCents !== null && freeFromCents > 0 ? `${fee}, free over ${formatRand(freeFromCents)}` : fee;
}

/** The vase drawing's label: "The vase is 32 cm high and 16 cm wide". */
export function vaseLabel(height: string, width: string): string {
  return `The vase is ${height} high and ${width} wide`;
}
