// One-tap share tools for an owner. Kgosi does no marketing for stores; these
// just build the links.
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
