// A store's product page in the original shop's design (components/storefront/StorePdp).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { publicUrl } from "@/lib/secret";
import { activeProduct, activeProducts, decodeParam, loadStore } from "@/lib/shop/store";
import { whatsappDigits } from "@/lib/shop/theme";
import { galleryOf, storeAccordions, toSMProduct } from "@/lib/shop/view";
import { StorePdp } from "@/components/storefront/StorePdp";

type Params = Promise<{ store: string; product: string }>;

/** Related pieces shown under a product, as on the original page. */
const RELATED = 4;

async function load(params: Params) {
  const { store: slug, product: raw } = await params;
  const store = await loadStore(slug);
  const productSlug = decodeParam(raw);
  if (!store || !productSlug) return null;
  if (store.status !== "open") return { store, product: null };
  const product = await activeProduct(store.id, productSlug);
  return product ? { store, product } : null;
}

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const found = await load(params);
  return found?.product ? { title: found.product.name } : {};
}

export default async function ProductPage({ params }: { params: Params }) {
  const found = await load(params);
  if (!found) notFound();
  const { store, product } = found;
  // A store on hold shows the layout's break page instead.
  if (!product) return null;
  const all = await activeProducts(store.id);
  const others = all.filter((p) => p.id !== product.id);
  const related = [
    ...others.filter((p) => p.category === product.category),
    ...others.filter((p) => p.category !== product.category),
  ].slice(0, RELATED);
  return (
    <StorePdp
      slug={store.slug}
      product={toSMProduct(product)}
      images={galleryOf(product)}
      sizes={product.sizes.length > 0 ? product.sizes : null}
      stock={product.stock}
      description={product.description}
      accordions={storeAccordions(store)}
      related={related.map(toSMProduct)}
      shareUrl={`${publicUrl()}/${store.slug}/p/${encodeURIComponent(product.slug)}`}
      askNumber={whatsappDigits(store.whatsapp)}
    />
  );
}
