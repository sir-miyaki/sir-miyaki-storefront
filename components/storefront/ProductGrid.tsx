// The small product grid used by every product list in a store (grid spec,
// approved 20 Dec): 2 across on a phone, 6 across on a desktop, square photos.
import type { ReactNode } from "react";
import styles from "./ProductGrid.module.css";

export interface ProductGridProps {
  /** The product cards, each a <ProductCard size="compact" />. */
  children: ReactNode;
}

export function ProductGrid({ children }: ProductGridProps) {
  return <div className={styles.grid}>{children}</div>;
}

export default ProductGrid;
