// A store's Collection page (/<slug>/shop), the original shop's Collection
// design (app/shop/page.tsx and Collection.module.css): masthead, category
// links in the department row, search, the FilterRail (Availability, Size, Max
// price), the toolbar with grid or list and sort, and the mobile filter drawer.
// The browse state lives in the URL, as on the original page.
"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Kicker, ProductCard, SMButton } from "@/components/ui";
import { SHOP_SORTS, type ShopSort } from "@/lib/catalog";
import { formatRand } from "@/lib/plans";
import {
  DEFAULT_BROWSE,
  PRICE_STEP_CENTS,
  SEARCH_HASH,
  SEARCH_INPUT_ID,
  applyBrowse,
  browseFilterCount,
  browseToQuery,
  parseBrowse,
  priceBounds,
  sizeOptionsOf,
  type StoreBrowseState,
} from "@/lib/shop/browse";
import { productHref, type StoreItem } from "@/lib/shop/view";
import { FilterRail } from "@/app/shop/FilterRail";
import styles from "@/app/shop/Collection.module.css";
import { Reveal } from "@/components/motion";
import { REVEAL_STAGGER_MS } from "@/components/ui/reveal";

type ListKey = "avail" | "sizes";

const toggleIn = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export interface StoreCollectionProps {
  slug: string;
  products: StoreItem[];
  /** The store's categories, without "All". */
  categories: string[];
}

export function StoreCollection({ slug, products, categories }: StoreCollectionProps) {
  const [shop, setShop] = useState<StoreBrowseState>(DEFAULT_BROWSE);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const shopRef = useRef(shop);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const base = `/${slug}/shop`;

  useEffect(() => {
    const read = () => {
      const next = parseBrowse(window.location.search, categories);
      shopRef.current = next;
      setShop(next);
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, [categories]);

  // Arriving from the header's search icon: the cursor goes in the search box,
  // as the original header's search opened with its box focused. The fragment
  // is then dropped so a reload or Back doesn't do it again.
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (window.location.hash !== SEARCH_HASH) return;
    searchRef.current?.focus();
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
  }, []);

  const update = useCallback((patch: Partial<StoreBrowseState>, opts?: { replace?: boolean }) => {
    const next = { ...shopRef.current, ...patch };
    shopRef.current = next;
    setShop(next);
    const url = window.location.pathname + browseToQuery(next);
    if (opts?.replace) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
  }, []);

  const toggle = (key: ListKey) => (v: string) =>
    update({ [key]: toggleIn(shopRef.current[key], v) } as Partial<StoreBrowseState>);

  const clearAll = () => update({ ...DEFAULT_BROWSE, sort: shopRef.current.sort, view: shopRef.current.view });

  const inCat = useMemo(() => (shop.cat ? products.filter((p) => p.cat === shop.cat) : products), [products, shop.cat]);
  const catCounts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const c of categories) out[c] = products.filter((p) => p.cat === c).length;
    return out;
  }, [products, categories]);
  const sizeOptions = useMemo(() => sizeOptionsOf(inCat, shop.sizes), [inCat, shop.sizes]);
  const bounds = useMemo(() => priceBounds(products), [products]);

  const list = useMemo(() => applyBrowse(products, shop), [products, shop]);
  const activeCount = browseFilterCount(shop);
  const anythingSet = activeCount > 0 || !!shop.q.trim() || !!shop.cat;

  useEffect(() => {
    if (!drawerOpen) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);
  const closeDrawer = () => {
    setDrawerOpen(false);
    toggleRef.current?.focus();
  };

  const catHref = (cat: string) => base + browseToQuery({ ...shop, cat, sizes: [] });

  const railFor = (trailing?: ReactNode) => (
    <FilterRail
      cats={new Set<string>()}
      avail={new Set(shop.avail)}
      sizes={new Set(shop.sizes)}
      sizeOptions={sizeOptions}
      maxPrice={shop.maxPrice > 0 ? Math.min(shop.maxPrice, bounds.max) : bounds.max}
      categoryCounts={{}}
      activeCount={activeCount}
      onToggleCat={() => {}}
      onToggleAvail={toggle("avail")}
      onToggleSize={toggle("sizes")}
      onMaxPrice={(v) => update({ maxPrice: v >= bounds.max ? 0 : v }, { replace: true })}
      onClear={clearAll}
      trailing={trailing}
      collectionOptions={[]}
      price={{ min: bounds.min, max: bounds.max, step: PRICE_STEP_CENTS, format: formatRand }}
    />
  );

  const resultsText = `${list.length} result${list.length === 1 ? "" : "s"}`;
  const showCategories = categories.length > 1;

  return (
    <main className={styles.page}>
      <section className={styles.masthead}>
        <Kicker style={{ display: "block", marginBottom: 12 }}>Shop all — {products.length} pieces</Kicker>
        <h1 className={styles.title}>{shop.cat || "The Collection"}</h1>
      </section>

      {showCategories && (
        <nav className={styles.deptNav} aria-label="Shop categories">
          <ul className={styles.deptList}>
            {["", ...categories].map((c) => {
              const on = shop.cat === c;
              const count = c ? catCounts[c] : products.length;
              return (
                <li key={c || "all"}>
                  <a
                    href={catHref(c)}
                    className={styles.deptLink}
                    aria-current={on ? "page" : undefined}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                      e.preventDefault();
                      update({ cat: c, sizes: [] });
                    }}
                  >
                    {c || "All"}
                    <span className={styles.deptCount}>{count}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      <div className={styles.layout}>
        <aside className={styles.railInline} aria-label="Filters">
          {railFor()}
        </aside>

        <div>
          <form
            role="search"
            className={styles.search}
            onSubmit={(e) => {
              e.preventDefault();
              update({ q: shopRef.current.q });
            }}
          >
            <span className={`material-symbols-outlined ${styles.searchIcon}`} aria-hidden="true">
              search
            </span>
            <input
              ref={searchRef}
              id={SEARCH_INPUT_ID}
              type="search"
              value={shop.q}
              onChange={(e) => update({ q: e.target.value }, { replace: true })}
              placeholder="Search products"
              aria-label="Search products"
              maxLength={100}
              className={styles.searchInput}
            />
            {shop.q && (
              <button type="button" className={styles.searchClear} aria-label="Clear search" onClick={() => update({ q: "" })}>
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            )}
          </form>

          <button
            ref={toggleRef}
            type="button"
            className={styles.filterToggle}
            onClick={() => setDrawerOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
          >
            Filter{activeCount > 0 ? ` · ${activeCount}` : ""}
          </button>

          <div className={styles.toolbar}>
            <span role="status" aria-live="polite">
              <Kicker>{resultsText}</Kicker>
            </span>
            <div className={styles.toolbarControls}>
              <div className={styles.viewToggle} role="group" aria-label="Layout">
                {(["grid", "list"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    className={styles.viewButton}
                    aria-pressed={shop.view === v}
                    aria-label={v === "grid" ? "Grid view" : "List view"}
                    title={v === "grid" ? "Grid view" : "List view"}
                    onClick={() => update({ view: v })}
                  >
                    <span className="material-symbols-outlined" aria-hidden="true">
                      {v === "grid" ? "grid_view" : "view_list"}
                    </span>
                  </button>
                ))}
              </div>
              <label className={styles.sortLabel}>
                <Kicker style={{ fontSize: 10 }}>Sort</Kicker>
                <select
                  value={shop.sort}
                  onChange={(e) => update({ sort: e.target.value as ShopSort })}
                  aria-label="Sort"
                  className={styles.sortSelect}
                >
                  {SHOP_SORTS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>

          {list.length === 0 ? (
            <div className={styles.empty}>
              <Kicker style={{ display: "block", marginBottom: 12 }}>
                {products.length === 0 ? "New pieces are on the way" : "Nothing matches"}
              </Kicker>
              {anythingSet && (
                <SMButton variant="outline" onClick={clearAll}>
                  Clear filters
                </SMButton>
              )}
            </div>
          ) : (
            <div className={shop.view === "list" ? styles.list : styles.grid}>
              {list.map((p, i) => (
                <Reveal key={p.id} delay={(i % 3) * REVEAL_STAGGER_MS}>
                  <ProductCard product={p} layout={shop.view} detail={p.cat} href={productHref(slug, p.slug)} />
                </Reveal>
              ))}
            </div>
          )}
        </div>
      </div>

      {drawerOpen && (
        <>
          <button type="button" className={styles.scrim} aria-label="Close filters" onClick={closeDrawer} />
          <div className={styles.drawer} role="dialog" aria-modal="true" aria-label="Filters">
            {railFor(
              <button ref={closeRef} type="button" className={styles.drawerClose} onClick={closeDrawer} aria-label="Close">
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>,
            )}
            <div className={styles.drawerDone}>
              <SMButton variant="solid" full onClick={closeDrawer}>
                Show {resultsText}
              </SMButton>
            </div>
          </div>
        </>
      )}
    </main>
  );
}
