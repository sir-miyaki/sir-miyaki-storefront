// A Grocery store's search (step 6, designs GA-search and GR-search-none,
// approved, computer and phone): a panel over the page with the search box,
// the Popular searches, and the results as they type, or the no-results lines.
"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { SMIcon } from "@/components/ui/SMIcon";
import { formatRand } from "@/lib/plans";
import { NO_RESULTS, SEARCH_MAX, resultCount, searchItems } from "@/lib/shop/grocery";
import styles from "./Grocery.module.css";

/** One product the search can find (only what a card shows). */
export interface SearchItem {
  id: string;
  name: string;
  group: string;
  /** The full group name, so "vegetables" finds a "Veg" card. */
  groupName?: string;
  kicker: string;
  price: number;
  image: string;
  href: string;
}

export interface GrocerySearchProps {
  items: SearchItem[];
  /** The Popular searches row; left out when empty. */
  popular: string[];
  /** "Browse everything in the shop". */
  browseHref: string;
  onClose: () => void;
}

export function GrocerySearch({ items, popular, browseHref, onClose }: GrocerySearchProps) {
  const [q, setQ] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  const typed = q.trim() !== "";
  const found = searchItems(items, q);
  return (
    <>
      <button type="button" className={styles.scrim} aria-label="Close search" onClick={onClose} />
      <div role="dialog" aria-modal="true" aria-label="Search" className={styles.search}>
        <div className={styles.searchIn}>
          <form role="search" className={styles.searchRow} onSubmit={(e) => e.preventDefault()}>
            <span className={styles.searchIcon}>
              <SMIcon name="search" size={22} />
            </span>
            <input
              ref={input}
              type="search"
              className={styles.searchInput}
              value={q}
              maxLength={SEARCH_MAX}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search products"
              autoComplete="off"
            />
            <button type="button" className={styles.iconBtn} aria-label="Close search" onClick={onClose}>
              <SMIcon name="close" size={22} />
            </button>
          </form>
          {popular.length > 0 ? (
            <div className={styles.searchBlock}>
              <span className={styles.searchPopularKick}>Popular</span>
              <div className={styles.chips}>
                {popular.map((w) => (
                  <button key={w} type="button" className={styles.chipButton} onClick={() => setQ(w)}>
                    {w}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {typed ? (
            <div className={styles.results} role="status" aria-live="polite">
              <span className={styles.resultsKick}>{resultCount(found.length)}</span>
              {found.length > 0 ? (
                found.map((p) => (
                  <Link key={p.id} href={p.href} prefetch={false} className={styles.result} onClick={onClose}>
                    <span className={styles.resultArt}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={p.image} alt="" loading="lazy" />
                    </span>
                    <span className={styles.resultText}>
                      <span className={styles.name}>{p.name}</span>
                      <span className={styles.kick10}>{p.kicker}</span>
                    </span>
                    <span className={styles.price}>{formatRand(p.price)}</span>
                  </Link>
                ))
              ) : (
                <>
                  <p className={styles.noneTitle}>{NO_RESULTS.title(q)}</p>
                  <p className={styles.noneText}>{NO_RESULTS.text}</p>
                  <Link href={browseHref} prefetch={false} className={styles.browse} onClick={onClose}>
                    {NO_RESULTS.browse}
                    <SMIcon name="arrow_forward" size={16} />
                  </Link>
                </>
              )}
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
