// GA-aisle's Sort and Filter boxes and the small grid under them. The boxes are
// drawn as plain bordered boxes; a real select sits over each, so the choice
// opens the phone's own picker.
"use client";

import { useState } from "react";
import { ProductCard } from "@/components/ui/ProductCard";
import { SMIcon } from "@/components/ui/SMIcon";
import { AISLE_FILTERS, AISLE_SORTS, sortAndFilter, type AisleFilter, type AisleSort, type GroceryItem } from "@/lib/shop/grocery";
import { productHref } from "@/lib/shop/view";
import { ProductGrid } from "./ProductGrid";
import styles from "./Grocery.module.css";
import shelf from "./Shelf.module.css";

/** A Categories store's own toolbar (step 16, HD-shop): its Sort and Filter
 *  choices, the first Sort choice, and the note at the right. */
export interface ShelfToolbar {
  sorts: readonly { value: AisleSort; label: string }[];
  filters: readonly { value: AisleFilter; label: string }[];
  sort: AisleSort;
  note: string;
}

/** The line at the right of the toolbar, as drawn. */
export const PER_KILO_NOTE = "Prices include the price per kilo";

/** Shown when a filter leaves nothing to show. */
export const NOTHING_MATCHES = "Nothing matches";

function Box<T extends string>({ label, value, options, onChange, fixed = false }: { label: string; value: T; options: readonly { value: T; label: string }[]; onChange: (v: T) => void; fixed?: boolean }) {
  const shown = options.find((o) => o.value === value)?.label ?? options[0].label;
  return (
    <label className={fixed ? `${styles.control} ${shelf.controlFixed}` : styles.control}>
      <span className={styles.kick10}>{label}</span>
      {shown}
      <SMIcon name="expand_more" size={16} />
      <select className={styles.controlSelect} aria-label={label} value={value} onChange={(e) => onChange(e.target.value as T)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

export function AisleListing({ slug, items, toolbar }: { slug: string; items: GroceryItem[]; toolbar?: ShelfToolbar }) {
  const [sort, setSort] = useState<AisleSort>(toolbar?.sort ?? "popular");
  const [filter, setFilter] = useState<AisleFilter>("all");
  const list = sortAndFilter(items, sort, filter);
  return (
    <>
      {toolbar ? (
        // HD-shop: the two boxes and the note sit in one row, the note at the right.
        <div className={shelf.toolbar}>
          <Box label="Sort" value={sort} options={toolbar.sorts} onChange={setSort} fixed />
          <Box label="Filter" value={filter} options={toolbar.filters} onChange={setFilter} fixed />
          <span className={shelf.toolbarNote}>{toolbar.note}</span>
        </div>
      ) : (
        <div className={styles.toolbar}>
          <div className={styles.controls}>
            <Box label="Sort" value={sort} options={AISLE_SORTS} onChange={setSort} />
            <Box label="Filter" value={filter} options={AISLE_FILTERS} onChange={setFilter} />
          </div>
          <span className={styles.note}>{PER_KILO_NOTE}</span>
        </div>
      )}
      {list.length === 0 ? (
        <div className={styles.empty} role="status">
          <span className={styles.kick}>{NOTHING_MATCHES}</span>
        </div>
      ) : (
        <ProductGrid>
          {list.map((p) => (
            <ProductCard key={p.id} product={p} size="compact" kicker={p.kicker} note={p.note} href={productHref(slug, p.slug)} />
          ))}
        </ProductGrid>
      )}
    </>
  );
}
