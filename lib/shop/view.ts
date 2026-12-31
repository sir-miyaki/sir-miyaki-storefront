// How a Kgosi store's products appear in the original shop's components
// (ProductCard, ProductGrid, the Collection page, the product page and the cart).
// Pure and client-safe: it turns a store's PublicProduct rows into the shapes
// those components already take, so every store reuses the original design.
import { deliveryCharge } from "./delivery";
import type { SMProduct, SMSize } from "@/components/ui/types";
import type { CartLine as ShopCartLine, CartState } from "@/lib/cart-client";
import type { CartLine } from "./cart";
import { lineKey } from "./cart";
import { variantFacts } from "./variant";
import { bigItemCharge } from "./big-item";
import { formatRand } from "@/lib/plans";
import { safeEmail, safeImageSrc, whatsappDigits } from "./theme";
import { isShelfKind } from "./grocery";

/** The fields of a store product these helpers read (PublicProduct satisfies it). */
export interface ViewProduct {
  id: string;
  slug: string;
  name: string;
  priceCents: number;
  compareAtCents: number | null;
  imageUrl: string | null;
  hoverImageUrl: string | null;
  galleryUrls: string[];
  tag: string;
  category: string;
  stock: number;
  createdAt: Date | string;
  sizes: Array<SMSize & { priceCents?: number | null }>;
  /** A big item (step 16, HD-bag); missing for most products. */
  bigItem?: boolean;
  /** Colours a pick needs (step 16); none for most products. */
  colours?: Array<{ name: string }>;
  /** The most letters of a name it takes (step 16, GF-product); missing or 0 for none. */
  personaliseMax?: number;
}

/** A store product as the original components see it, plus its slug for links. */
export type StoreItem = SMProduct & { slug: string };

/** Shown where a product has no photo yet: a plain card in the shop's raised colour. */
export const PLACEHOLDER_IMAGE =
  "data:image/svg+xml;utf8," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3 4"><rect width="3" height="4" fill="#E8E1D3"/></svg>',
  );

/** Products with this many or fewer left show the "Only N left" note. */
export const LOW_STOCK_AT = 5;

/** The category a product is filed under; uncategorised products go under "Other". */
export function categoryLabel(category: string): string {
  return category.trim() || "Other";
}

const isoDate = (d: Date | string): string => (typeof d === "string" ? d : d.toISOString());

/** A store product in the original SMProduct shape (prices stay in cents). */
export function toSMProduct(p: ViewProduct): StoreItem {
  const onSale = p.compareAtCents !== null && p.compareAtCents > p.priceCents;
  const tag = p.tag.trim() || (onSale ? "Sale" : "");
  const inStockSizes = p.sizes.filter((s) => s.stock > 0).map((s) => s.label);
  const item: StoreItem = {
    id: p.id,
    slug: p.slug,
    name: p.name,
    collection: categoryLabel(p.category),
    cat: categoryLabel(p.category),
    price: p.priceCents,
    image: safeImageSrc(p.imageUrl) ?? PLACEHOLDER_IMAGE,
    createdAt: isoDate(p.createdAt),
    cents: true,
  };
  if (onSale) item.compareAt = p.compareAtCents!;
  const hover = safeImageSrc(p.hoverImageUrl);
  if (hover) item.hoverImage = hover;
  if (tag) {
    item.tag = tag;
    // Every label uses the original shop's solid tag, as "New" and "Sale" did there.
    item.tagTone = "voltage";
  }
  if (p.stock <= 0) item.soldOut = true;
  else if (p.stock <= LOW_STOCK_AT) item.lowStock = p.stock;
  if (p.sizes.length > 0) item.sizes = inStockSizes;
  return item;
}

/** Address of a product's page in a store. */
export function productHref(storeSlug: string, productSlug: string): string {
  return `/${storeSlug}/p/${encodeURIComponent(productSlug)}`;
}

/** First paragraph of the about text for the hero, the rest for the about band. */
export function splitAbout(about: string): { lead: string; rest: string } {
  const parts = about
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  return { lead: parts[0] ?? "", rest: parts.slice(1).join(" ") };
}

/**
 * Whether the store's home page shows an about band to link to: its about
 * text has more than one paragraph (the first goes in the hero, the rest in
 * the band), as StoreHome's splitAbout divides it.
 */
export function hasAboutBand(about: string): boolean {
  return about.split(/\n+/).filter((s) => s.trim()).length > 1;
}

/** "All" first, then each category the store uses, in first-seen order. */
export function storeCategories(products: Pick<ViewProduct, "category">[]): { value: string; label: string }[] {
  const seen: string[] = [];
  for (const p of products) {
    const c = categoryLabel(p.category);
    if (!seen.includes(c)) seen.push(c);
  }
  return [{ value: "all", label: "All" }, ...seen.map((c) => ({ value: c, label: c }))];
}

/** The product page gallery: the main photo, the hover photo, then the extra photos. */
export function galleryOf(p: Pick<ViewProduct, "imageUrl" | "hoverImageUrl" | "galleryUrls">): string[] {
  const out: string[] = [];
  for (const raw of [p.imageUrl, p.hoverImageUrl, ...p.galleryUrls]) {
    const src = safeImageSrc(raw);
    if (src && !out.includes(src)) out.push(src);
  }
  return out.length > 0 ? out : [PLACEHOLDER_IMAGE];
}

/** How many of a product (in a size, and a colour, for a product sold in them) can be bought. */
export function availableFor(p: Pick<ViewProduct, "stock" | "sizes" | "colours">, size: string): number {
  return variantFacts({ priceCents: 0, ...p }, size)?.stock ?? 0;
}

/** A cart line resolved against the store's current products. */
export interface ResolvedLine {
  line: CartLine;
  product: ViewProduct;
  /** How many of this line can be bought now. */
  available: number;
}

/**
 * The saved cart lines that still match a product (and, for a product sold in
 * sizes, one of its sizes). Lines for products that are gone, or with a size the
 * product doesn't have, are dropped.
 */
export function resolveLines(lines: CartLine[], products: ViewProduct[]): ResolvedLine[] {
  const byId = new Map(products.map((p) => [p.id, p]));
  const out: ResolvedLine[] = [];
  for (const line of lines) {
    const product = byId.get(line.productId);
    if (!product) continue;
    if (!variantFacts(product, line.size)) continue;
    out.push({ line, product, available: availableFor(product, line.size) });
  }
  return out;
}

/** The cart in the original cart components' shape, with amounts in cents. */
export function cartState(resolved: ResolvedLine[], deliveryCents: number, freeFromCents: number | null = null, bigItemFeeCents: number | null = null): CartState {
  const lines: ShopCartLine[] = resolved.map(({ line, product }) => ({
    id: lineKey(line.productId, line.size),
    productId: product.id,
    name: product.name,
    size: line.size,
    qty: line.qty,
    price: variantFacts(product, line.size)?.priceCents ?? product.priceCents,
    image: safeImageSrc(product.imageUrl) ?? PLACEHOLDER_IMAGE,
  }));
  const subtotal = lines.reduce((sum, l) => sum + l.price * l.qty, 0);
  const shipping = lines.length > 0 ? deliveryCharge(subtotal, deliveryCents, freeFromCents) : 0;
  // HD-bag's big-item fee (step 16), shown at checkout as the server will charge it.
  const bigItem = bigItemCharge(resolved.some((r) => r.product.bigItem), bigItemFeeCents);
  return bigItem > 0 ? { lines, subtotal, shipping, bigItem, total: subtotal + shipping + bigItem } : { lines, subtotal, shipping, total: subtotal + shipping };
}

/** The demo bar, word for word as every demo store's drawings draw it. */
export const DEMO_ANNOUNCEMENT = "Demo store · PayFast test mode, nothing is charged";

/** The store's announcement line: the demo notice (demo stores) and delivery.
 *  With Free delivery from set (approved 28 Dec): "Delivery R95, free from R1,500". */
export function storeAnnouncement(
  store: { isDemo: boolean; kind?: string | null; deliveryCents: number; freeDeliveryFromCents?: number | null },
  formatCents: (c: number) => string,
): string {
  // The Grocery template's demo drawings (GA-home and the five step 16 stores)
  // draw the bar as this one line, with no delivery. The older demo stores
  // keep the bar their approved pictures show (e2e/visual.spec.ts), which is
  // listed for Tshepo to decide.
  if (store.isDemo && isShelfKind(store.kind)) return DEMO_ANNOUNCEMENT;
  const parts: string[] = [];
  if (store.isDemo) parts.push("Kgosi demo store", "Orders use PayFast's test mode and nothing is charged");
  const freeFrom = store.freeDeliveryFromCents ?? 0;
  if (store.deliveryCents <= 0) parts.push("Free delivery");
  else if (freeFrom > 0) parts.push(`Delivery ${formatCents(store.deliveryCents)}, free from ${formatCents(freeFrom)}`);
  else parts.push(`Delivery ${formatCents(store.deliveryCents)}`);
  return parts.join(" · ");
}

/** The store's delivery line. With Free delivery from set (approved 28 Dec):
 *  "Delivery is R95, free on orders of R1,500 or more." */
export function deliveryLine(deliveryCents: number, freeFromCents: number | null): string {
  if (deliveryCents <= 0) return "Delivery is free.";
  if (freeFromCents !== null && freeFromCents > 0) {
    return `Delivery is ${formatRand(deliveryCents)}, free on orders of ${formatRand(freeFromCents)} or more.`;
  }
  return `Delivery is ${formatRand(deliveryCents)} on every order.`;
}

/** The rows under the add button: what the store's own settings say, nothing invented. */
export function storeAccordions(store: {
  deliveryCents: number;
  freeDeliveryFromCents?: number | null;
  contactEmail: string | null;
  whatsapp: string | null;
}) {
  const email = safeEmail(store.contactEmail);
  const wa = whatsappDigits(store.whatsapp);
  const reach = email && wa ? `email ${email} or WhatsApp +${wa}` : email ? `email ${email}` : wa ? `WhatsApp +${wa}` : null;
  return [
    {
      h: "Delivery",
      b: deliveryLine(store.deliveryCents, store.freeDeliveryFromCents ?? null),
    },
    { h: "Payment", b: "You pay on PayFast's secure page. Your card details go to PayFast, never to this store." },
    {
      h: "Questions",
      b: reach ? `Ask the store anything: ${reach}.` : "Ask the store anything using the links at the bottom of the page.",
    },
  ];
}


/** True when the request path (set by middleware.ts) is this store's home page. */
export function isStoreHome(slug: string, path: string | null): boolean {
  if (!path) return false;
  const trimmed = path.length > 1 ? path.replace(/\/+$/, "") : path;
  return trimmed === `/${slug}`;
}
