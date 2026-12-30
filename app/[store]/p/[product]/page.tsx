// A store's product page in the original shop's design (components/storefront/StorePdp).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { publicUrl } from "@/lib/secret";
import { activeProduct, activeProducts, decodeParam, loadStore, storeAisles } from "@/lib/shop/store";
import { whatsappDigits } from "@/lib/shop/theme";
import { galleryOf, productHref, storeAccordions, toSMProduct } from "@/lib/shop/view";
import { StorePdp } from "@/components/storefront/StorePdp";
import { GroceryPdp } from "@/components/storefront/GroceryPdp";
import { aisleHref, aislesHref, groceryItem, isGroceryKind } from "@/lib/shop/grocery";
import { unitLine } from "@/lib/shop/unit-line";
import { restockAction } from "./restock-action";
import { ProductReviews } from "@/components/storefront/reviews/ProductReviews";
import { productReviews } from "@/lib/shop/reviews";
import { accountPath } from "@/lib/shop/shopper-paths";
import { recordProductView } from "@/lib/visits";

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
  // One person's view of this product today counts once (FO-visits; lib/visits.ts).
  await recordProductView(store.id, product.id);
  const all = await activeProducts(store.id);
  const others = all.filter((p) => p.id !== product.id);
  const related = [
    ...others.filter((p) => p.category === product.category),
    ...others.filter((p) => p.category !== product.category),
  ];
  const shareUrl = `${publicUrl()}/${store.slug}/p/${encodeURIComponent(product.slug)}`;
  // A Grocery product sold without sizes gets the Grocery page (GA-product);
  // the drawings have no sizes on it.
  if (isGroceryKind(store.kind) && product.sizes.length === 0) {
    const picked = related.slice(0, GROCERY_RELATED);
    const aisles = await storeAisles(store.id);
    const item = groceryItem(product, aisles);
    const aisle = aisles.find((a) => a.id === product.categoryId) ?? null;
    const reviews = await productReviews(store.id, product.id);
    return (
      <GroceryPdp
        slug={store.slug}
        id={product.id}
        name={product.name}
        description={product.description}
        priceCents={product.priceCents}
        compareAtCents={product.compareAtCents}
        unitLine={unitLine(product)}
        kicker={item.groupName}
        aislesHref={aislesHref(store.slug)}
        aisle={aisle ? { label: aisle.name, href: aisleHref(store.slug, aisle.id) } : null}
        images={galleryOf(product)}
        stock={product.stock}
        accordions={storeAccordions(store)}
        // "More from the store" draws the group alone under the name ("Fruit").
        related={picked.map((p) => {
          const card = groceryItem(p, aisles);
          return { item: toSMProduct(p), href: productHref(store.slug, p.slug), kicker: card.group };
        })}
        wishlistHref={`/${store.slug}/wishlist`}
        shareUrl={shareUrl}
        restock={restockAction.bind(null, store.slug, product.slug)}
        reviews={<ProductReviews reviews={reviews.shown} ratings={reviews.ratings} ordersHref={accountPath(store.slug)} />}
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
