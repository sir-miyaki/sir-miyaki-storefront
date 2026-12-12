import type { PublicProduct } from "@/lib/shop/store";
import { onSale, Price } from "./Price";
import { ProductTile } from "./ProductTile";
import styles from "./storefront.module.css";

export function ProductCard({ slug, product }: { slug: string; product: PublicProduct }) {
  const soldOut = product.stock <= 0;
  return (
    <li>
      <a href={`/${slug}/p/${encodeURIComponent(product.slug)}`} className={styles.card}>
        <ProductTile
          name={product.name}
          imageUrl={product.imageUrl}
          soldOut={soldOut}
          tag={onSale(product.priceCents, product.compareAtCents) ? "Sale" : null}
        />
        <span className={styles.cardName}>{product.name}</span>
        <Price priceCents={product.priceCents} compareAtCents={product.compareAtCents} />
      </a>
    </li>
  );
}
