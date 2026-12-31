// What a cart line's size field holds (step 16, HD-product's priced sizes and
// colour swatches): the size label alone ("Large"), or with a colour, the size
// and the colour joined by "|" ("Large|Blush clay", or "|Sage" for a product
// with colours and no sizes). The browser keeps only that; the price and the
// stock of the pick always come from the store's own products on the server.
// Pure and client-safe.

export const COLOUR_SEP = "|";

/** A size label (letters, digits, spaces and . / + -, up to 12) and an
 *  optional colour name (letters, spaces, & ' and -, up to 24). */
export const VARIANT_RE = /^[A-Za-z0-9 ./+-]{0,12}(\|[A-Za-z][A-Za-z &'-]{0,23})?$/;

export interface Variant {
  size: string;
  colour: string;
}

export function splitVariant(value: string): Variant {
  const at = value.indexOf(COLOUR_SEP);
  return at < 0 ? { size: value, colour: "" } : { size: value.slice(0, at), colour: value.slice(at + 1) };
}

export function joinVariant(size: string, colour: string): string {
  return colour ? `${size}${COLOUR_SEP}${colour}` : size;
}

/** The facts about a product that decide what can be bought and at what price. */
export interface VariantProduct {
  priceCents: number;
  stock: number;
  sizes: Array<{ label: string; stock: number; priceCents?: number | null }>;
  colours?: Array<{ name: string }>;
}

/** The stock and price of one pick, or null when the product has no such pick
 *  (a size or colour it doesn't have, or one missing that it needs). */
export function variantFacts(p: VariantProduct, value: string): { stock: number; priceCents: number } | null {
  const { size, colour } = splitVariant(value);
  const colours = p.colours ?? [];
  if (colours.length > 0 ? !colours.some((c) => c.name === colour) : colour !== "") return null;
  const sizes = p.sizes ?? [];
  if (sizes.length === 0) return size === "" ? { stock: Math.max(0, p.stock), priceCents: p.priceCents } : null;
  const s = sizes.find((z) => z.label === size);
  return s ? { stock: Math.max(0, s.stock), priceCents: s.priceCents ?? p.priceCents } : null;
}

/** Every pick a product offers, in picker order. */
export function variantValues(p: VariantProduct): string[] {
  const sizes = p.sizes.length > 0 ? p.sizes.map((s) => s.label) : [""];
  const colours = (p.colours ?? []).map((c) => c.name);
  return colours.length > 0 ? sizes.flatMap((s) => colours.map((c) => joinVariant(s, c))) : sizes;
}

/** A pick in words: "Large · Blush clay", "Large", "Sage", or "" for none. */
export function variantWords(value: string): string {
  const { size, colour } = splitVariant(value);
  return [size, colour].filter(Boolean).join(" · ");
}
