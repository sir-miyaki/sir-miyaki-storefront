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

/** The photo's bytes and type, and whether its store can show its storefront. */
export async function readPhoto(id: string): Promise<{ bytes: Uint8Array; mime: PhotoType; open: boolean } | null> {
  const photo = await prisma.storeProductPhoto.findUnique({
    where: { id },
    select: { bytes: true, mime: true, store: { include: { subscription: true } } },
  });
  if (!photo) return null;
  return { bytes: photo.bytes, mime: photo.mime as PhotoType, open: storefrontShows(photo.store) };
}

export { photoIdOf };
