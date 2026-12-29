// A store's product page in the original shop's design (components/storefront/StorePdp).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { publicUrl } from "@/lib/secret";
import { activeProduct, activeProducts, decodeParam, loadStore } from "@/lib/shop/store";
import { whatsappDigits } from "@/lib/shop/theme";
import { galleryOf, storeAccordions, toSMProduct } from "@/lib/shop/view";
import { StorePdp } from "@/components/storefront/StorePdp";
import { GroceryPdp } from "@/components/storefront/GroceryPdp";
import { groceryCard, groceryExtras, groceryKicker, isGrocery } from "@/lib/shop/grocery";
import { unitPriceLine } from "@/lib/shop/unit-price";
import { restockAction } from "./restock-action";

type Params = Promise<{ store: string; product: string }>;

/** Related pieces shown under a product, as on the original page. */
const RELATED = 4;
/** "More from the store" on a Grocery product, as GA-product draws it. */
const GROCERY_RELATED = 3;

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
  ];
  const shareUrl = `${publicUrl()}/${store.slug}/p/${encodeURIComponent(product.slug)}`;
  // A Grocery product sold without sizes gets the Grocery page (GA-product);
  // the drawings have no sizes on it.
  if (isGrocery(store.kind) && product.sizes.length === 0) {
    const picked = related.slice(0, GROCERY_RELATED);
    const extras = await groceryExtras(store.id, [product.id, ...picked.map((p) => p.id)]);
    const extra = extras.get(product.id);
    const aisle = product.category.trim();
    return (
      <GroceryPdp
        slug={store.slug}
        id={product.id}
        name={product.name}
        description={product.description}
        priceCents={product.priceCents}
        compareAtCents={product.compareAtCents}
        unitLine={unitPriceLine({ ...product, soldBy: extra?.soldBy ?? "each" })}
        kicker={groceryKicker(product, extra)}
        aislesHref={`/${store.slug}/shop`}
        aisle={aisle ? { label: aisle, href: `/${store.slug}/shop?category=${encodeURIComponent(aisle)}` } : null}
        images={galleryOf(product)}
        stock={product.stock}
        accordions={storeAccordions(store)}
        related={picked.map((p) => groceryCard(store.slug, p, extras.get(p.id), false))}
        wishlistHref={`/${store.slug}/wishlist`}
        shareUrl={shareUrl}
        restock={restockAction.bind(null, store.slug, product.slug)}
      />
    );
  }
  return (
    <StorePdp
      slug={store.slug}
      product={toSMProduct(product)}
      images={galleryOf(product)}
      sizes={product.sizes.length > 0 ? product.sizes : null}
      stock={product.stock}
      description={product.description}
      accordions={storeAccordions(store)}
      related={related.slice(0, RELATED).map(toSMProduct)}
      shareUrl={shareUrl}
      askNumber={whatsappDigits(store.whatsapp)}
    />
  );
}
