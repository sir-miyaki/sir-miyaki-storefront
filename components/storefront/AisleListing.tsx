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
import { fittingItems, usePhones, type PhoneSetup } from "./phones/Phones";
import { fitLine } from "@/lib/shop/phones";
import { withPhone } from "@/lib/shop/shelf-looks";

/** PH-shop: only what fits the phone, with its fit line, and the phone's
 *  name in the Filter box's words ("Fits Demo phone A2"). */
export type PhoneListing = PhoneSetup & { filterLabel: string };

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

const NO_PHONES: PhoneSetup = { slug: "", models: [], isDemo: false };

export function AisleListing({ slug, items, toolbar, phones = null, wasFirst = false }: { slug: string; items: GroceryItem[]; toolbar?: ShelfToolbar; phones?: PhoneListing | null; wasFirst?: boolean }) {
  const [sort, setSort] = useState<AisleSort>(toolbar?.sort ?? "popular");
  const [filter, setFilter] = useState<AisleFilter>("all");
  const { current } = usePhones(phones ?? NO_PHONES);
  const list = sortAndFilter(phones ? fittingItems(items, current) : items, sort, filter);
  const filters = toolbar && phones ? toolbar.filters.map((f) => (f.value === "all" ? { ...f, label: withPhone(phones.filterLabel, current) } : f)) : toolbar?.filters;
  return (
    <>
      {toolbar ? (
        // HD-shop: the two boxes and the note sit in one row, the note at the right.
        <div className={shelf.toolbar}>
          <Box label="Sort" value={sort} options={toolbar.sorts} onChange={setSort} fixed />
          <Box label="Filter" value={filter} options={filters ?? toolbar.filters} onChange={setFilter} fixed />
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
          {list.map((p) => {
            const line = phones ? fitLine(p.fits, p.fitNote, current) : p.note;
            const product = phones && p.fits.length > 0 ? { ...p, tag: "Fits your phone", tagTone: "voltage" as const } : p;
            return <ProductCard key={p.id} product={product} size="compact" kicker={p.kicker} note={line} noteIcon={phones && line ? "check_circle" : undefined} wasFirst={wasFirst} href={productHref(slug, p.slug)} />;
          })}
        </ProductGrid>
      )}
    </>
  );
}
