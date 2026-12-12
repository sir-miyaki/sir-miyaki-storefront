// Product picture, or a tile with the product's first letter when there is none.
import { safeImageSrc } from "@/lib/shop/theme";
import styles from "./storefront.module.css";

export function ProductTile({
  name,
  imageUrl,
  tag,
  soldOut,
  className,
}: {
  name: string;
  imageUrl: string | null;
  tag?: string | null;
  soldOut?: boolean;
  className?: string;
}) {
  const src = safeImageSrc(imageUrl);
  const initial = Array.from(name.trim())[0]?.toUpperCase() ?? "?";
  return (
    <div className={[styles.tile, className].filter(Boolean).join(" ")}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element -- owner images live on other hosts
        <img src={src} alt={name} className={styles.tileImg} loading="lazy" referrerPolicy="no-referrer" />
      ) : (
        <div className={styles.placeholder} aria-hidden="true">
          {initial}
        </div>
      )}
      {soldOut ? (
        <span className={`${styles.tag} ${styles.tagSoldOut}`}>Sold out</span>
      ) : tag ? (
        <span className={styles.tag}>{tag}</span>
      ) : null}
    </div>
  );
}
