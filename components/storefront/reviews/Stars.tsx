// A row of five stars, filled up to the rating, with "N out of 5 stars" for
// screen readers (RV-list, RV-one, RV-approved, GA-product, GR-review-sent).
// Server-safe: no hooks.
import { SMIcon } from "@/components/ui/SMIcon";
import { starsWords } from "@/lib/shop/review-words";
import styles from "./Reviews.module.css";

export function Stars({ rating, size, color, label = true, className }: { rating: number; size: number; color: string; label?: boolean; className?: string }) {
  return (
    <span className={`${styles.stars} ${className ?? ""}`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <SMIcon key={n} name="star" size={size} color={color} fill={n <= rating} />
      ))}
      {label ? <span className={styles.srOnly}>{starsWords(rating)}</span> : null}
    </span>
  );
}
