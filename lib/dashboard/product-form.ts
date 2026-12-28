// The owner's Add product and Edit product form as drawn (FD-form,
// FD-uploading, FD-missing, FD-edit): photos, name, description, price,
// stock, sizes and "Show in my store". It is turned into the product fields
// that lib/dashboard/products.ts checks and keeps, so every limit there still
// holds. What the drawn form doesn't show stays as it was: the category, the
// hover photo and the label. The was-price stays too, unless the new price
// is at or above it (the sale is over).
//
// Sizes (FD-form-sizes, approved 28 Dec): the owner ticks the sizes sold and
// gives each its own stock; the form sends them as "S: 6" lines and the
// product's Stock is their total ("24, from the sizes"). A product with no
// sizes ticked keeps its own Stock box.
import type { Store, StoreSubscription } from "@prisma/client";
import { centsToInput, checked, parseRandToCents, str, type Raw } from "./forms";
import { createProduct, getProduct, MAX_GALLERY, parseStockBase, updateProduct, type ProductResult } from "./products";
import { cleanUnsavedPhotos, dropUnusedPhotos, ownPhotoIds } from "./product-photos";
import { photoIdOf } from "./photo-check";
import { PRODUCT_WORDS } from "./product-words";

type StoreRef = Pick<Store, "id"> & { subscription: Pick<StoreSubscription, "plan"> | null };

const MAX_PHOTO_FIELD = 20 * 600;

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
    else if (key === "price") {
      const typed = str(raw, "price");
      out.price = !typed ? PRODUCT_WORDS.priceMissing : parseRandToCents(typed) === null ? PRODUCT_WORDS.priceNotNumber : message;
    }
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

  const stockText = str(raw, "stock") || "0";

  // Only https addresses and this store's own uploaded photos are kept.
  const listed = photoList(raw).slice(0, MAX_GALLERY + 1);
  const ownIds = await ownPhotoIds(store.id, listed.map(photoIdOf).filter((x): x is string => x !== null));
  const keep = new Set([existing?.imageUrl, ...(existing?.galleryUrls ?? [])].filter(Boolean));
  const photos = listed.filter((u) => {
    const pid = photoIdOf(u);
    return pid ? ownIds.has(pid) : keep.has(u);
  });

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
    sizes: str(raw, "sizes").slice(0, 2000),
    active: checked(raw, "active") ? "on" : "",
  };

  const res = id === null ? await createProduct(store, productRaw) : await updateProduct(store, id, productRaw, typeof raw.stockBase === "string" ? parseStockBase(str(raw, "sizesBase").slice(0, 2000), str(raw, "stockBase").slice(0, 10)) : null);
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
