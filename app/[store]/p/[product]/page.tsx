import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/db";
import { publicUrl } from "@/lib/secret";
import { decodeParam, loadStore } from "@/lib/shop/store";
import { whatsappDigits } from "@/lib/shop/theme";
import { AddToCart } from "@/components/storefront/AddToCart";
import { onSale, Price } from "@/components/storefront/Price";
import { ProductTile } from "@/components/storefront/ProductTile";
import { ShareButtons } from "@/components/storefront/ShareButtons";
import styles from "@/components/storefront/storefront.module.css";

type Params = Promise<{ store: string; product: string }>;

async function load(params: Params) {
  const { store: slug, product: raw } = await params;
  const store = await loadStore(slug);
  const productSlug = decodeParam(raw);
  if (!store || !productSlug) return null;
  if (store.status !== "open") return { store, product: null };
  const product = await prisma.storeProduct.findFirst({ where: { storeId: store.id, slug: productSlug, active: true } });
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
  const url = `${publicUrl()}/${store.slug}/p/${encodeURIComponent(product.slug)}`;
  const soldOut = product.stock <= 0;
  return (
    <article className={styles.product}>
      <ProductTile
        name={product.name}
        imageUrl={product.imageUrl}
        soldOut={soldOut}
        tag={onSale(product.priceCents, product.compareAtCents) ? "Sale" : null}
      />
      <div>
        <p className={styles.small}>
          <a href={`/${store.slug}`}>← All products</a>
        </p>
        <h1 className={styles.h1}>{product.name}</h1>
        <Price priceCents={product.priceCents} compareAtCents={product.compareAtCents} />
        {product.description ? <p className={styles.description}>{product.description}</p> : null}
        <p className={`${styles.small} ${styles.muted}`}>
          {soldOut ? "Sold out" : product.stock <= 5 ? `Only ${product.stock} left` : "In stock"}
        </p>
        <AddToCart slug={store.slug} productId={product.id} stock={product.stock} />
        <ShareButtons url={url} title={product.name} askNumber={whatsappDigits(store.whatsapp)} />
      </div>
    </article>
  );
}
