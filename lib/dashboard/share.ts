// One-tap share tools for an owner. Kgosi does no marketing for stores; these
// just build the links.
import { prisma } from "@/lib/db";
import { publicUrl } from "@/lib/secret";

export function storeUrl(slug: string): string {
  return `${publicUrl()}/${slug}`;
}

export function shareLinks(name: string, slug: string) {
  const url = storeUrl(slug);
  const text = `Shop ${name} online: ${url}`;
  return {
    url,
    whatsapp: `https://wa.me/?text=${encodeURIComponent(text)}`,
    facebook: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`,
  };
}

/** The address as Share your store (OS-share) shows it: no https://. */
export function shownAddress(url: string): string {
  return url.replace(/^https?:\/\//, "");
}

/** Facebook's share page for any link (a product's too). */
export function facebookShare(url: string): string {
  return `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
}

/** The most products "Share one product" lists: the newest shown ones. */
export const SHARE_PRODUCTS = 20;

export async function shareProducts(storeId: string) {
  return prisma.storeProduct.findMany({
    where: { storeId, active: true },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    take: SHARE_PRODUCTS,
    select: { id: true, slug: true, name: true, imageUrl: true },
  });
}

/** The first time the owner uses a share tool ticks "Share your store" on the to-do list. */
export async function markShared(storeId: string, now = new Date()): Promise<void> {
  await prisma.store.updateMany({ where: { id: storeId, sharedAt: null }, data: { sharedAt: now } });
}
