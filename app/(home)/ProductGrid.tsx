// Sir Miyaki — Home product grid. Ported from designs/components/storefront.jsx
// (ProductGrid). Category chips with live counts; ProductCard grid is
// mobile-first responsive (1-up phone / 2-up tablet / 3-up desktop) via CSS
// module. Bound to data via SM_API.getProducts (mock until 0023).
"use client";

import { useMemo, useState } from "react";
import {
  FilterChips,
  Kicker,
  ProductCard,
  type SMProduct,
} from "@/components/ui";
import { SM_PRODUCT_CATEGORIES, filterProducts, withCounts } from "@/lib/sm-api";
import styles from "./ProductGrid.module.css";

export interface ProductGridProps {
  /** Full product list (from SM_API.getProducts). */
  products: SMProduct[];
  onOpen?: (product: SMProduct) => void;
}

export function ProductGrid({ products, onOpen }: ProductGridProps) {
  const [cat, setCat] = useState("all");
  const options = useMemo(() => withCounts(SM_PRODUCT_CATEGORIES, products), [products]);
  const list = useMemo(() => filterProducts(products, cat), [products, cat]);

  return (
    <section style={{ padding: "64px var(--gutter)" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-end",
          marginBottom: 32,
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <div>
          <Kicker style={{ display: "block", marginBottom: 10 }}>
            Index — {products.length} pieces
          </Kicker>
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 38,
              color: "var(--fg-heading)",
              margin: 0,
            }}
          >
            The collection
          </h2>
        </div>
        <FilterChips options={options} value={cat} onChange={setCat} />
      </div>
      {list.length > 0 ? (
        <div className={styles.grid}>
          {list.map((p) => (
            <ProductCard key={p.id} product={p} onOpen={onOpen} />
          ))}
        </div>
      ) : (
        <div style={{ padding: "48px 0", textAlign: "center" }}>
          <Kicker>No pieces in this category</Kicker>
        </div>
      )}
    </section>
  );
}

export default ProductGrid;
