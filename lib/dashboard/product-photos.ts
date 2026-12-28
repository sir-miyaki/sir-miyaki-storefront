// Product photos (FD-uploading, FD-edit): keep a checked file for one store,
// and read one back for /api/product-photos/<id>. Every query is scoped by
// store, so a photo id from another store is never kept on a product.
import { prisma } from "@/lib/db";
import { storefrontShows } from "@/lib/shop/store";
import { photoIdOf, photoPath, photoType, type PhotoType } from "./photo-check";

export type PhotoResult = { ok: true; url: string } | { ok: false };

/** Keep an uploaded photo for the store, or refuse a file that isn't one. */
export async function savePhoto(storeId: string, bytes: Uint8Array): Promise<PhotoResult> {
  const mime = photoType(bytes);
  if (!mime) return { ok: false };
  const photo = await prisma.storeProductPhoto.create({
    data: { storeId, mime, size: bytes.length, bytes: Buffer.from(bytes) },
    select: { id: true },
  });
  return { ok: true, url: photoPath(photo.id) };
}

/** The ids, among these, of photos that belong to this store. */
export async function ownPhotoIds(storeId: string, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const rows = await prisma.storeProductPhoto.findMany({ where: { storeId, id: { in: ids } }, select: { id: true } });
  return new Set(rows.map((r) => r.id));
}

/** The photo's bytes and type, its store, and whether its store can show its storefront. */
export async function readPhoto(id: string): Promise<{ bytes: Uint8Array; mime: PhotoType; open: boolean; storeId: string } | null> {
  const photo = await prisma.storeProductPhoto.findUnique({
    where: { id },
    select: { bytes: true, mime: true, storeId: true, store: { include: { subscription: true } } },
  });
  if (!photo) return null;
  return { bytes: photo.bytes, mime: photo.mime as PhotoType, open: storefrontShows(photo.store), storeId: photo.storeId };
}

/** Whether this user is the store's owner or staff: they still see its photos
 *  while the storefront is hidden or on hold. Shoppers don't. */
export async function isPhotoTeam(storeId: string, userId: string | null | undefined): Promise<boolean> {
  if (!userId) return false;
  const member = await prisma.storeMember.findUnique({ where: { storeId_userId: { storeId, userId } }, select: { role: true } });
  return member?.role === "owner" || member?.role === "staff";
}

/** Photos never saved on a product go after this long (an upload left behind
 *  when the form was closed without saving). */
export const UNSAVED_PHOTO_MS = 24 * 3_600_000;
/** How often the server looks for them (instrumentation.ts). */
export const PHOTO_CLEANUP_EVERY_MS = 3_600_000;

/** The photo ids that this store's products show. */
async function usedPhotoIds(storeId: string): Promise<Set<string>> {
  const products = await prisma.storeProduct.findMany({
    where: { storeId },
    select: { imageUrl: true, hoverImageUrl: true, galleryUrls: true },
  });
  const used = new Set<string>();
  for (const p of products) {
    for (const url of [p.imageUrl, p.hoverImageUrl, ...p.galleryUrls]) {
      const id = url ? photoIdOf(url) : null;
      if (id) used.add(id);
    }
  }
  return used;
}

/** Deletes those of these photos (by address) that no product of the store
 *  shows any more: photos taken off a product when it is saved or deleted. */
export async function dropUnusedPhotos(storeId: string, urls: Array<string | null | undefined>): Promise<number> {
  const ids = [...new Set(urls.map((u) => (u ? photoIdOf(u) : null)).filter((x): x is string => x !== null))];
  if (ids.length === 0) return 0;
  const used = await usedPhotoIds(storeId);
  const gone = ids.filter((id) => !used.has(id));
  if (gone.length === 0) return 0;
  const res = await prisma.storeProductPhoto.deleteMany({ where: { storeId, id: { in: gone } } });
  return res.count;
}

/** Deletes photos older than a day that no product shows (one store, or all). */
export async function cleanUnsavedPhotos(now = new Date(), storeId?: string): Promise<number> {
  const old = await prisma.storeProductPhoto.findMany({
    where: { createdAt: { lt: new Date(now.getTime() - UNSAVED_PHOTO_MS) }, ...(storeId ? { storeId } : {}) },
    select: { id: true, storeId: true },
  });
  let deleted = 0;
  for (const sid of new Set(old.map((p) => p.storeId))) {
    const used = await usedPhotoIds(sid);
    const gone = old.filter((p) => p.storeId === sid && !used.has(p.id)).map((p) => p.id);
    if (gone.length > 0) deleted += (await prisma.storeProductPhoto.deleteMany({ where: { storeId: sid, id: { in: gone } } })).count;
  }
  return deleted;
}

export { photoIdOf };
