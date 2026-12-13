// A store's product page: the original shop's product page (PdpView: gallery
// with thumbs, tags, Price, SizeSelector, QuantityStepper, AddToCart, the
// accordion rows and the related rail), with the store's own product, sizes,
// stock and delivery. Adding opens the original cart drawer.
"use client";

import { PdpView } from "@/app/product/[id]/Pdp";
import { useCart } from "@/app/cart/CartProvider";
import type { SMSize } from "@/components/ui/types";
import { MAX_QTY } from "@/lib/shop/cart";
import { productHref, type StoreItem } from "@/lib/shop/view";
import { ShareButtons } from "./ShareButtons";

export interface StorePdpProps {
  slug: string;
  product: StoreItem;
  images: string[];
  /** The product's sizes with stock, or null when it is sold without sizes. */
  sizes: SMSize[] | null;
  /** Stock of a product sold without sizes. */
  stock: number;
  description: string;
  accordions: { h: string; b: string }[];
  related: StoreItem[];
  shareUrl: string;
  askNumber: string | null;
}

export function StorePdp({ slug, product, images, sizes, stock, description, accordions, related, shareUrl, askNumber }: StorePdpProps) {
  const { add, openDrawer, busy } = useCart();
  const relatedSlug = new Map(related.map((r) => [r.id, r.slug]));
  const maxQty = (size: string) => {
    const left = sizes ? (sizes.find((s) => s.label === size)?.stock ?? 0) : stock;
    return Math.max(1, Math.min(MAX_QTY, left));
  };
  return (
    <main>
      <PdpView
        product={product}
        images={images}
        sizes={sizes}
        busy={busy}
        onAdd={async (size, qty) => {
          await add({ productId: product.id, size, qty });
          openDrawer();
        }}
        related={related}
        description={description}
        accordions={accordions}
        backHref={`/${slug}/shop`}
        relatedHref={(p) => productHref(slug, relatedSlug.get(p.id) ?? p.id)}
        maxQty={maxQty}
        footer={<ShareButtons url={shareUrl} title={product.name} askNumber={askNumber} />}
      />
    </main>
  );
}
