import { formatRand } from "@/lib/plans";
import styles from "./storefront.module.css";

export function onSale(priceCents: number, compareAtCents: number | null | undefined): boolean {
  return typeof compareAtCents === "number" && compareAtCents > priceCents;
}

export function Price({ priceCents, compareAtCents }: { priceCents: number; compareAtCents?: number | null }) {
  const sale = onSale(priceCents, compareAtCents);
  return (
    <span className={styles.price}>
      <span>{formatRand(priceCents)}</span>
      {sale ? (
        <s className={styles.was}>
          <span className={styles.srOnly}>Was </span>
          {formatRand(compareAtCents!)}
        </s>
      ) : null}
    </span>
  );
}
