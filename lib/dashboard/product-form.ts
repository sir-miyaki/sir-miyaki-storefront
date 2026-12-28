// The owner's Add product and Edit product form as drawn (FD-form,
// FD-uploading, FD-missing, FD-edit): photos, name, description, price,
// stock, sizes and "Show in my store". It is turned into the product fields
// that lib/dashboard/products.ts checks and keeps, so every limit there still
// holds. What the drawn form doesn't show stays as it was: the category, the
// hover photo and the label. The was-price stays too, unless the new price
// is at or above it (the sale is over).
//
// Sizes are typed as a list ("S, M, L, XL") with one Stock for the product.
// Per-size stock is never re-split (the per-size design is still waiting):
// - a product with no per-size stock yet shares its Stock out evenly across
//   the sizes, the first sizes taking any remainder;
// - a product that has per-size stock keeps each size's amount (a size added
//   to the list starts at 0, a size taken off goes); a changed Stock total is
//   refused with the form's red banner and nothing is saved.
import type { Store, StoreSubscription } from "@prisma/client";
import { centsToInput, checked, parseRandToCents, str, type Raw } from "./forms";
import { createProduct, getProduct, parseProduct, MAX_GALLERY, MAX_SIZES, updateProduct, type ProductResult, type SizeInput } from "./products";
import { cleanUnsavedPhotos, dropUnusedPhotos, ownPhotoIds } from "./product-photos";
import { photoIdOf } from "./photo-check";
import { fixCount, PRODUCT_WORDS } from "./product-words";

type StoreRef = Pick<Store, "id"> & { subscription: Pick<StoreSubscription, "plan"> | null };
type Existing = NonNullable<Awaited<ReturnType<typeof getProduct>>>;

const SIZE_LABEL_RE = /^[A-Za-z0-9./+-](?:[A-Za-z0-9 ./+-]{0,10}[A-Za-z0-9./+-])?$/;
const MAX_PHOTO_FIELD = 20 * 600;

/** "S, M, L, XL" -> labels, or what is wrong (the size checks' own words). */
export function parseSizeList(text: string): { ok: true; labels: string[] } | { ok: false; error: string } {
  const labels = text
    .split(",")
    .map((l) => l.trim())
    .filter(Boolean);
  if (labels.length > MAX_SIZES) return { ok: false, error: `Add up to ${MAX_SIZES} sizes.` };
  const seen = new Set<string>();
  for (const label of labels) {
    if (!SIZE_LABEL_RE.test(label)) {
      return { ok: false, error: `Size names use letters, numbers, spaces and . / + - only, up to 12 characters. Check "${label.slice(0, 30)}".` };
    }
    if (seen.has(label.toLowerCase())) return { ok: false, error: `${label} is listed twice.` };
    seen.add(label.toLowerCase());
  }
  return { ok: true, labels };
}

/** Each size's stock. With per-size history the amounts are kept as they are
 *  (null when the typed total differs: that change is refused). With none,
 *  the total is shared out evenly. */
export function shareStock(labels: string[], total: number, before: SizeInput[]): SizeInput[] | null {
  if (before.length > 0) {
    const kept = labels.map((label) => ({ label, stock: before.find((z) => z.label === label)?.stock ?? 0 }));
    const beforeTotal = before.reduce((s, z) => s + z.stock, 0);
    return total === beforeTotal ? kept : null;
  }
  const each = Math.floor(total / labels.length);
  const extra = total % labels.length;
  return labels.map((label, i) => ({ label, stock: each + (i < extra ? 1 : 0) }));
}

/** The photos' addresses as the form sends them, one per line. */
export function photoList(raw: Raw): string[] {
  return str(raw, "photos")
    .slice(0, MAX_PHOTO_FIELD)
    .split(/\r?\n/)
    .map((u) => u.trim())
    .filter(Boolean);
}

/** The drawn form's values, as a failed save gives them back. */
function drawnValues(raw: Raw): Record<string, string> {
  const v: Record<string, string> = {};
  for (const k of ["name", "description", "price", "stock", "sizes", "photos"]) v[k] = str(raw, k);
  v.active = checked(raw, "active") ? "on" : "";
  return v;
}

/** The drawn words for what is wrong (FD-missing; "Make this shorter." approved 28 Dec). */
function drawnErrors(raw: Raw, errors: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, message] of Object.entries(errors)) {
    if (key === "name") out.name = str(raw, "name") ? PRODUCT_WORDS.tooLong : PRODUCT_WORDS.nameMissing;
    else if (key === "description") out.description = PRODUCT_WORDS.tooLong;
    else if (key === "price") out.price = parseRandToCents(str(raw, "price")) === null ? PRODUCT_WORDS.priceMissing : message;
    else if (key === "stock" || key === "sizes") out[key] = message;
    else if (key === "imageUrl" || key === "galleryUrls") out.photos = message;
  }
  return out;
}

/** Save the drawn form: a new product (id null) or changes to one of this store's. */
export async function saveDrawnProduct(store: StoreRef, id: string | null, raw: Raw): Promise<ProductResult> {
  const values = drawnValues(raw);
  const existing = id === null ? null : await getProduct(store.id, id);
  if (id !== null && !existing) return { ok: false, values, message: "That product isn't in this store." };

  const errors: Record<string, string> = {};
  const sizeList = parseSizeList(str(raw, "sizes"));
  if (!sizeList.ok) errors.sizes = sizeList.error;
  const stockText = str(raw, "stock") || "0";
  const stockOk = /^\d{1,6}$/.test(stockText);

  // Only https addresses and this store's own uploaded photos are kept.
  const listed = photoList(raw).slice(0, MAX_GALLERY + 1);
  const ownIds = await ownPhotoIds(store.id, listed.map(photoIdOf).filter((x): x is string => x !== null));
  const keep = new Set([existing?.imageUrl, ...(existing?.galleryUrls ?? [])].filter(Boolean));
  const photos = listed.filter((u) => {
    const pid = photoIdOf(u);
    return pid ? ownIds.has(pid) : keep.has(u);
  });

  const shared = sizeList.ok && sizeList.labels.length > 0 && stockOk ? shareStock(sizeList.labels, Number(stockText), existing?.sizes ?? []) : [];
  // Changing the total of a product with per-size stock would wipe each
  // size's amount: refuse that one change, keep what was typed, save nothing.
  if (shared === null) return { ok: false, values, message: fixCount(1) };

  const priceCents = parseRandToCents(str(raw, "price"));
  const compareAt = existing?.compareAtCents ?? null;
  const productRaw: Raw = {
    name: str(raw, "name"),
    description: str(raw, "description"),
    category: existing?.category ?? "",
    price: str(raw, "price"),
    compareAt: compareAt !== null && priceCents !== null && compareAt > priceCents ? centsToInput(compareAt) : "",
    imageUrl: photos[0] ?? "",
    hoverImageUrl: existing?.hoverImageUrl ?? "",
    galleryUrls: photos.slice(1).join("\n"),
    tag: existing?.tag ?? "",
    stock: stockText,
    sizes: shared.map((z) => `${z.label}: ${z.stock}`).join("\n"),
    active: checked(raw, "active") ? "on" : "",
  };

  if (Object.keys(errors).length > 0) {
    // Nothing is saved while the size list is wrong; the other fields are checked too.
    const checkedRaw = parseProduct(productRaw);
    const others = checkedRaw.ok ? {} : drawnErrors(raw, checkedRaw.errors);
    return { ok: false, errors: { ...others, ...errors }, values };
  }
  const res = id === null ? await createProduct(store, productRaw) : await updateProduct(store, id, productRaw);
  if (res.ok) {
    // Photos taken off the product go, and so do the store's day-old uploads
    // that were never saved on a product.
    await dropUnusedPhotos(store.id, [existing?.imageUrl, existing?.hoverImageUrl, ...(existing?.galleryUrls ?? [])]);
    await cleanUnsavedPhotos(new Date(), store.id);
    return res;
  }
  if (res.errors) return { ok: false, errors: drawnErrors(raw, res.errors), values };
  return { ok: false, values, message: res.message };
}
