// A store's product page in the original shop's design (components/storefront/StorePdp).
import type { Metadata } from "next";
import type React from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { publicUrl } from "@/lib/secret";
import { activeProduct, activeProducts, decodeParam, loadStore, storeAisles } from "@/lib/shop/store";
import { whatsappDigits } from "@/lib/shop/theme";
import { galleryOf, productHref, storeAccordions, toSMProduct } from "@/lib/shop/view";
import { StorePdp } from "@/components/storefront/StorePdp";
import { GroceryPdp } from "@/components/storefront/GroceryPdp";
import { aisleHref, aislesHref, groceryItem, isCategoryShelfKind, isShelfKind, shelfBase } from "@/lib/shop/grocery";
import { deliveryBoxTitle, specRows } from "@/lib/shop/shelf-product";
import { seeSetLabel, setHref } from "@/lib/shop/shelf-sets";
import { storeSets } from "@/lib/shop/shelf-sets-data";
import { helpPaths } from "@/lib/shop/store-help-words";
import { ShelfSize } from "@/components/storefront/ShelfSize";
import { unitLine } from "@/lib/shop/unit-line";
import { perKgLine } from "@/lib/shop/pack";
import { shelfLook, type ShelfProductLook } from "@/lib/shop/shelf-looks";
import { PhoneBar } from "@/components/storefront/phones/Phones";
import { restockAction } from "./restock-action";
import { ProductReviews } from "@/components/storefront/reviews/ProductReviews";
import { productReviews } from "@/lib/shop/reviews";
import { average } from "@/lib/shop/review-words";
import { accountPath } from "@/lib/shop/shopper-paths";
import { recordProductView } from "@/lib/visits";
import { prisma } from "@/lib/db";
import { defaultWrap, giftBoxText, giftTick, madeText, madeTitle } from "@/lib/shop/gift";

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
  // the drawings have no sizes on it. The Categories kinds (step 16) share it,
  // with HD-product's parts.
  // A Categories product may come in priced sizes and colours (HD-product).
  if (isShelfKind(store.kind) && (product.sizes.length === 0 || isCategoryShelfKind(store.kind))) {
    const aisles = await storeAisles(store.id);
    const shelf = isCategoryShelfKind(store.kind);
    // HD-product's "Goes with" names its pieces; without them, the others.
    const named = shelf ? product.goesWith.flatMap((s) => others.filter((o) => o.slug === s)) : [];
    const picked = (named.length > 0 ? named : related).slice(0, GROCERY_RELATED);
    const base = shelfBase(store.kind);
    const aisle = aisles.find((a) => a.id === product.categoryId) ?? null;
    const own = shelfLook(store.kind)?.product ?? null;
    // PH-product: the store's phones, for the bar and the "Your phone" fieldset.
    const phoneSetup = shelfLook(store.kind)?.phones ? { slug: store.slug, models: store.phoneModels, isDemo: store.isDemo } : null;
    const shelfParts = shelf ? await categoryParts(store, product, aisles, own) : null;
    const sub = aisle && product.subCategoryId ? (aisle.subs.find((x) => x.id === product.subCategoryId) ?? null) : null;
    const item = groceryItem(product, aisles);
    const reviews = await productReviews(store.id, product.id);
    // HD-product's stars line: the approved reviews' average and count.
    const rating = shelf && reviews.ratings.length > 0 ? { avg: average(reviews.ratings), count: reviews.ratings.length } : null;
    return (
      <GroceryPdp
        slug={store.slug}
        id={product.id}
        name={own ? product.shortName || product.name : product.name}
        description={product.description}
        priceCents={product.priceCents}
        compareAtCents={product.compareAtCents}
        unitLine={perKgLine(product.priceCents, product.packGrams) ?? unitLine(product)}
        kicker={product.pdpKicker.trim() || product.pageKicker || item.groupName}
        crumbSub={own && sub && aisle ? { label: sub.name, href: aisleHref(store.slug, aisle.id, sub.id, base) } : null}
        crumbName={own ? product.crumbName : undefined}
        suits={own ? product.suits : undefined}
        sizeLegend={own?.sizeLegend}
        sellOut={own?.sellOut}
        remindWeeks={own?.sellOut ? product.remindWeeks : null}
        top={phoneSetup ? <PhoneBar setup={phoneSetup} /> : null}
        phones={phoneSetup ? { setup: phoneSetup, fits: product.fits } : null}
        aislesHref={aislesHref(store.slug, base)}
        aisle={aisle ? { label: aisle.name, href: aisleHref(store.slug, aisle.id, null, base) } : null}
        images={galleryOf(product)}
        stock={product.stock}
        rating={rating}
        sizes={
          shelf
            ? product.sizes.map((z) => ({ label: z.label, detail: z.detail, priceCents: z.priceCents ?? product.priceCents, stock: z.stock, unit: perKgLine(z.priceCents ?? product.priceCents, z.grams) }))
            : undefined
        }
        colours={shelf ? product.colours : undefined}
        accordions={shelfParts?.accordions ?? storeAccordions(store)}
        openRows={shelfParts?.openRows}
        optionLabel={shelf ? product.optionLabel : undefined}
        personalise={shelf && product.personaliseMax > 0 ? { label: product.personaliseLabel, max: product.personaliseMax, note: product.personaliseNote, drawing: product.personaliseDrawing } : null}
        tags={shelf ? product.pdpTags : undefined}
        warning={shelf && product.warningTitle.trim() ? { title: product.warningTitle.trim(), text: product.warningText.trim() } : null}
        giftBox={shelfParts?.giftBox ?? null}
        wrapTick={shelfParts?.wrapTick ?? null}
        crumbRoot={shelf ? "Categories" : undefined}
        deliveryBox={shelfParts?.deliveryBox ?? null}
        relatedHead={shelfParts?.relatedHead}
        // "More from the store" draws the group alone under the name ("Fruit").
        related={picked.map((p) => {
          const card = groceryItem(p, aisles);
          return shelf
            ? { item: card, href: productHref(store.slug, p.slug), kicker: card.kicker, note: card.note }
            : { item: toSMProduct(p), href: productHref(store.slug, p.slug), kicker: card.group };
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

type LoadedStore = NonNullable<Awaited<ReturnType<typeof loadStore>>>;
type LoadedProduct = NonNullable<Awaited<ReturnType<typeof activeProduct>>>;

/** HD-product's parts on a Categories store: Size and weight, Made of, Care
 *  and Returns (the first two open, as drawn), the delivery box and the
 *  "Goes with" heading with its set link. A part with no words is left out.
 *  A gift store's product (step 16, GF-product, TY-product) draws its own
 *  rows, open or closed as drawn, the made-to-order box, the gift box or
 *  tick, and its own heading over the pieces under it. */
async function categoryParts(store: LoadedStore, product: LoadedProduct, aisles: Awaited<ReturnType<typeof storeAisles>>, own: ShelfProductLook | null) {
  const gift = shelfLook(store.kind)?.gift;
  if (gift) return giftParts(store, product, gift);
  const rows = specRows(product.specs);
  const accordions: { h: string; b: React.ReactNode; open?: boolean }[] = [];
  const line = product.deliveryLine.trim();
  const deliveryBox = line ? { title: deliveryBoxTitle(store.deliveryCents, store.freeDeliveryFromCents ?? null), text: line } : null;
  if (own) {
    // PT-product: the feeding guide, the ingredients and the returns line,
    // all drawn open; the section under the page names no set.
    // PH-product's first row: the phones it fits.
    const fitRows = specRows(product.fitRows);
    if (own.fitTitle && fitRows.length > 0) accordions.push({ h: own.fitTitle, b: <ShelfSize rows={fitRows} drawing="" /> });
    if (rows.length > 0) accordions.push({ h: own.specsTitle, b: <ShelfSize rows={rows} drawing="" /> });
    if (product.madeOf.trim()) accordions.push({ h: own.madeOfTitle, b: product.madeOf.trim() });
    if (product.care.trim()) accordions.push({ h: own.careTitle, b: product.care.trim() });
    else accordions.push({ h: own.careTitle, b: <Link href={helpPaths(store.slug).shipping} prefetch={false}>See Delivery &amp; returns.</Link> });
    return { accordions, openRows: accordions.length, deliveryBox, relatedHead: { kicker: own.relatedKicker, title: own.relatedTitle, link: null }, giftBox: null, wrapTick: null };
  }
  if (rows.length > 0) accordions.push({ h: "Size and weight", b: <ShelfSize rows={rows} drawing={product.sizeDrawing} /> });
  if (product.madeOf.trim()) accordions.push({ h: "Made of", b: product.madeOf.trim() });
  const openRows = accordions.length;
  if (product.care.trim()) accordions.push({ h: "Care", b: product.care.trim() });
  // Returns' words aren't drawn (its row is drawn closed): it points to the
  // store's Delivery & returns page.
  accordions.push({ h: "Returns", b: <Link href={helpPaths(store.slug).shipping} prefetch={false}>See Delivery &amp; returns.</Link> });
  const all = (await activeProducts(store.id)).map((p) => groceryItem(p, aisles));
  const [set] = await storeSets(store.id, all);
  return {
    accordions,
    openRows: Math.max(1, openRows),
    deliveryBox,
    relatedHead: {
      kicker: "Goes with",
      title: "Pieces that sit well with it",
      link: set ? { label: seeSetLabel(set.name), href: setHref(store.slug, set.slug) } : null,
    },
    giftBox: null,
    wrapTick: null,
  };
}

type GiftLookOf = NonNullable<NonNullable<ReturnType<typeof shelfLook>>["gift"]>;

async function giftParts(store: LoadedStore, product: LoadedProduct, gift: GiftLookOf) {
  const [sections, wraps] = await Promise.all([
    prisma.storeProductSection.findMany({ where: { productId: product.id }, orderBy: { sortOrder: "asc" } }),
    prisma.storeGiftWrap.findMany({ where: { storeId: store.id }, orderBy: { sortOrder: "asc" } }),
  ]);
  const help = <Link href={helpPaths(store.slug).shipping} prefetch={false}>See Delivery &amp; returns.</Link>;
  const accordions = sections.map((sec) => {
    const rows = specRows(sec.rows);
    // A row with no words of its own (GF-product's closed Delivery row) points to Delivery & returns.
    const b: React.ReactNode = rows.length > 0 ? <ShelfSize rows={rows} drawing="" /> : sec.body.trim() || help;
    return { h: sec.title, b, open: sec.open };
  });
  const made = product.makeDays ?? 0;
  const line = product.deliveryLine.trim();
  const deliveryBox =
    made > 0 && store.deliveryTime.trim()
      ? { icon: "schedule", title: madeTitle(made), text: madeText(store.deliveryTime.trim(), made + (store.deliveryMaxDays ?? 0)) }
      : line
        ? { title: deliveryBoxTitle(store.deliveryCents, store.freeDeliveryFromCents ?? null), text: line }
        : null;
  const wrap = store.giftMessageMax > 0 ? defaultWrap(wraps) : null;
  const tag = product.tag.trim();
  return {
    accordions,
    openRows: 0,
    deliveryBox,
    relatedHead: { kicker: gift.related.kicker.replace("{tag}", tag.toLowerCase()), title: gift.related.title, link: null },
    giftBox: wrap && gift.pdpGift === "box" ? { text: giftBoxText(wrap.priceCents), href: `/${store.slug}/gift` } : null,
    wrapTick: wrap && gift.pdpGift === "tick" ? { label: giftTick(wrap.priceCents), line: store.giftLine, wrapId: wrap.id } : null,
  };
}
