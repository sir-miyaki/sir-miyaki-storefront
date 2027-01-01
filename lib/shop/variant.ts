// What a cart line's size field holds (step 16, HD-product's priced sizes and
// colour swatches): the size label alone ("Large"), or with a colour, the size
// and the colour joined by "|" ("Large|Blush clay", or "|Sage" for a product
// with colours and no sizes), and on a product that takes a name (step 16,
// GF-product's "Name on the mug"), that name after "#" ("Bear#Lerato"). The
// browser keeps only that; the price and the
// stock of the pick always come from the store's own products on the server.
// Pure and client-safe.

export const COLOUR_SEP = "|";
export const NAME_SEP = "#";

/** The most letters any name on a product may have; each product sets its own, lower. */
export const NAME_MAX = 24;

/** A name a shopper adds: letters (any alphabet), spaces, ' and -, starting
 *  with a letter, up to NAME_MAX. Never markup: it is shown as text only. */
export const NAME_RE = /^\p{L}[\p{L} '-]{0,23}$/u;

/** A size label (letters, digits, spaces and . / + -, up to 12), an optional
 *  colour name (letters, spaces, & ' and -, up to 24) and an optional name. */
export const VARIANT_RE = /^[A-Za-z0-9 ./+-]{0,12}(\|[A-Za-z][A-Za-z &'-]{0,23})?(#\p{L}[\p{L} '-]{0,23})?$/u;

export interface Variant {
  size: string;
  colour: string;
  /** The name to add ("Lerato"), or "". */
  name: string;
}

export function splitVariant(value: string): Variant {
  const hash = value.indexOf(NAME_SEP);
  const name = hash < 0 ? "" : value.slice(hash + 1);
  const pick = hash < 0 ? value : value.slice(0, hash);
  const at = pick.indexOf(COLOUR_SEP);
  return at < 0 ? { size: pick, colour: "", name } : { size: pick.slice(0, at), colour: pick.slice(at + 1), name };
}

export function joinVariant(size: string, colour: string, name = ""): string {
  const pick = colour ? `${size}${COLOUR_SEP}${colour}` : size;
  return name ? `${pick}${NAME_SEP}${name}` : pick;
}

/** The pick without its name: "Bear#Lerato" → "Bear". */
export function variantBase(value: string): string {
  const hash = value.indexOf(NAME_SEP);
  return hash < 0 ? value : value.slice(0, hash);
}

/** A name as the shopper typed it, cleaned for the bag: spaces trimmed and
 *  run together. Null when it isn't a name this product takes. */
export function cleanName(raw: string, max: number): string | null {
  const name = raw.normalize("NFC").replace(/\s+/g, " ").trim();
  if (name === "") return "";
  if (max <= 0 || [...name].length > Math.min(max, NAME_MAX) || !NAME_RE.test(name)) return null;
  return name;
}

/** The facts about a product that decide what can be bought and at what price. */
export interface VariantProduct {
  priceCents: number;
  stock: number;
  sizes: Array<{ label: string; stock: number; priceCents?: number | null }>;
  /** A colour's own stock (PH-bag's sold-out mustard case); null: the size's or product's. */
  colours?: Array<{ name: string; stock?: number | null }>;
  /** The most letters of a name it takes (0 or missing: none). */
  personaliseMax?: number;
}

/** The stock and price of one pick, or null when the product has no such pick
 *  (a size or colour it doesn't have, or one missing that it needs). */
export function variantFacts(p: VariantProduct, value: string): { stock: number; priceCents: number } | null {
  const { size, colour, name } = splitVariant(value);
  if (name && cleanName(name, p.personaliseMax ?? 0) !== name) return null;
  const colours = p.colours ?? [];
  if (colours.length > 0 ? !colours.some((c) => c.name === colour) : colour !== "") return null;
  const own = colours.find((c) => c.name === colour)?.stock;
  const cap = (n: number) => Math.max(0, typeof own === "number" ? Math.min(n, own) : n);
  const sizes = p.sizes ?? [];
  if (sizes.length === 0) return size === "" ? { stock: cap(p.stock), priceCents: p.priceCents } : null;
  const s = sizes.find((z) => z.label === size);
  return s ? { stock: cap(s.stock), priceCents: s.priceCents ?? p.priceCents } : null;
}

/** Every pick a product offers, in picker order. */
export function variantValues(p: VariantProduct): string[] {
  const sizes = p.sizes.length > 0 ? p.sizes.map((s) => s.label) : [""];
  const colours = (p.colours ?? []).map((c) => c.name);
  return colours.length > 0 ? sizes.flatMap((s) => colours.map((c) => joinVariant(s, c))) : sizes;
}

/** A pick in words: "Large · Blush clay", "Large", "Sage", "Bear · Name:
 *  Lerato" (GF-bag), or "" for none. */
export function variantWords(value: string): string {
  const { size, colour, name } = splitVariant(value);
  return [size, colour, name ? `Name: ${name}` : ""].filter(Boolean).join(" · ");
}
