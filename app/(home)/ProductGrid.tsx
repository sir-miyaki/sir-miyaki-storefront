// Kgosi — Home product grid. Ported from designs/components/storefront.jsx
// (ProductGrid). Category chips with live counts; ProductCard grid is
// mobile-first responsive (1-up phone / 2-up tablet / 3-up desktop) via CSS
// module. Bound to data via SM_API.getProducts (mock until 0023).
"use client";

import { useMemo, useState, type ReactNode } from "react";
import {
  FilterChips,
  Kicker,
  ProductCard,
  type SMProduct,
} from "@/components/ui";
import { SM_PRODUCT_CATEGORIES, categoryOf, withCounts } from "@/lib/sm-api";
import { Reveal } from "@/components/motion";
import { REVEAL_STAGGER_MS } from "@/components/ui/reveal";
import styles from "./ProductGrid.module.css";

export interface GridCategory {
  value: string;
  label: string;
}

export interface ProductGridProps {
  /** Full product list (from SM_API.getProducts). */
  products: SMProduct[];
  onOpen?: (product: SMProduct) => void;
  /** Chips to filter by; the shop's own categories by default. */
  categories?: GridCategory[];
  /** Which chip a product belongs to; the shop's own rule by default. */
  categoryFor?: (product: SMProduct) => string;
  /** Where each card links; `/product/<id>` by default. */
  hrefFor?: (product: SMProduct) => string;
  kicker?: ReactNode;
  title?: ReactNode;
  emptyLabel?: ReactNode;
  id?: string;
}

export function ProductGrid({
  products,
  onOpen,
  categories = SM_PRODUCT_CATEGORIES,
  categoryFor = categoryOf,
  hrefFor,
  kicker,
  title = "The collection",
  emptyLabel = "No pieces in this category",
  id,
}: ProductGridProps) {
  const [cat, setCat] = useState("all");
  const options = useMemo(
    () => withCounts(categories, products, categoryFor),
    [categories, products, categoryFor],
  );
  const list = useMemo(
    () => (cat === "all" || cat === "All" ? products : products.filter((p) => categoryFor(p) === cat)),
    [products, cat, categoryFor],
  );
  const showChips = categories.length > 1;

  return (
    <section id={id} style={{ padding: "64px var(--gutter)" }}>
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
            {kicker ?? <>Index — {products.length} pieces</>}
          </Kicker>
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: 38,
              color: "var(--fg-heading)",
              margin: 0,
            }}
          >
            {title}
          </h2>
        </div>
        {showChips ? <FilterChips options={options} value={cat} onChange={setCat} /> : null}
      </div>
      {list.length > 0 ? (
        <div className={styles.grid}>
          {list.map((p, i) => (
            <Reveal key={p.id} delay={(i % 3) * REVEAL_STAGGER_MS}>
              <ProductCard product={p} onOpen={onOpen} href={hrefFor?.(p)} />
            </Reveal>
          ))}
        </div>
      ) : (
        <div style={{ padding: "48px 0", textAlign: "center" }}>
          <Kicker>{emptyLabel}</Kicker>
        </div>
      )}
    </section>
  );
}

export default ProductGrid;
