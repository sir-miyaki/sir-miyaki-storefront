// Kgosi demo store — Collection (PLP), route `/shop`. Ported from
// designs/components/collection.jsx (CollectionPage + FilterBlock), then grown
// into a general shop browser: department links (Clothing / Footwear /
// Accessories), product-type chips, a search box, Collection / Availability /
// Size / Max-price filters, sorting (incl. Newest) and a grid / list switch.
//
// Everything filters client-side over SM_API.getProducts(). The whole browse
// state lives in the URL (?q=&category=&type=&collection=&avail=&size=&max=
// &sort=&view=), so a filtered view is a plain link and the back button walks
// back through earlier filters. We use the native History API (Next syncs it)
// rather than useRouter, so the page also renders outside the app router.
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ProductCard, Kicker, SMButton } from "@/components/ui";
import { SM_API, categoryOf, type SMProduct } from "@/lib/sm-api";
import {
  DEFAULT_SHOP_STATE,
  SHOP_SORTS,
  SM_DEPARTMENTS,
  activeFilterCount,
  applyShop,
  deptLabel,
  deptOfType,
  parseShopState,
  shopStateToQuery,
  sortSizes,
  typeLabel,
  typesInDept,
  type ShopSort,
  type ShopState,
} from "@/lib/catalog";
import { FilterRail } from "./FilterRail";
import styles from "./Collection.module.css";

type ListKey = "types" | "collections" | "avail" | "sizes";

const toggleIn = (list: string[], v: string) =>
  list.includes(v) ? list.filter((x) => x !== v) : [...list, v];

export default function CollectionPage() {
  const [catalogue, setCatalogue] = useState<SMProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [shop, setShop] = useState<ShopState>(DEFAULT_SHOP_STATE);
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Latest browse state for event handlers (kept in step by read() / update()).
  const shopRef = useRef(shop);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadError(false);
    SM_API.getProducts()
      .then((list) => {
        if (!active) return;
        setCatalogue(list);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setLoadError(true);
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Read the browse state from the URL on load, and again on back / forward.
  useEffect(() => {
    const read = () => {
      const next = parseShopState(window.location.search);
      shopRef.current = next;
      setShop(next);
    };
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);

  /** Change the browse state and write it to the URL (a new history entry). */
  const update = useCallback((patch: Partial<ShopState>, opts?: { replace?: boolean }) => {
    const next = { ...shopRef.current, ...patch };
    shopRef.current = next;
    setShop(next);
    const url = window.location.pathname + shopStateToQuery(next);
    if (opts?.replace) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
  }, []);

  const toggle = (key: ListKey) => (v: string) =>
    update({ [key]: toggleIn(shopRef.current[key], v) } as Partial<ShopState>);

  /** Clear filters, search and department; keep the sort and layout the shopper chose. */
  const clearAll = () =>
    update({
      ...DEFAULT_SHOP_STATE,
      sort: shopRef.current.sort,
      view: shopRef.current.view,
    });

  const inDept = useMemo(
    () => (shop.dept ? catalogue.filter((p) => deptOfType(p.type) === shop.dept) : catalogue),
    [catalogue, shop.dept],
  );

  // Collection counts — same buckets the prototype/`withCounts` produce.
  const categoryCounts = useMemo(
    () => ({
      drop002: catalogue.filter((p) => categoryOf(p) === "drop002").length,
      core: catalogue.filter((p) => categoryOf(p) === "core").length,
      access: catalogue.filter((p) => categoryOf(p) === "access").length,
    }),
    [catalogue],
  );

  const deptCounts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const d of SM_DEPARTMENTS) {
      out[d.value] = catalogue.filter((p) => deptOfType(p.type) === d.value).length;
    }
    return out;
  }, [catalogue]);

  // Type chips: only the types that have products in the current department.
  const typeChips = useMemo(
    () =>
      typesInDept(shop.dept)
        .map((t) => ({ ...t, count: inDept.filter((p) => p.type === t.value).length }))
        .filter((t) => t.count > 0),
    [inDept, shop.dept],
  );

  // Sizes on offer in the current department, in picker order (plus any picked).
  const sizeOptions = useMemo(() => {
    const all = new Set<string>(shop.sizes);
    for (const p of inDept) for (const z of p.sizes ?? []) all.add(z);
    return sortSizes([...all]);
  }, [inDept, shop.sizes]);

  const list = useMemo(() => applyShop(catalogue, shop), [catalogue, shop]);
  const activeCount = activeFilterCount(shop);
  const anythingSet = activeCount > 0 || !!shop.q.trim() || !!shop.dept;

  // Drawer: Escape closes it; focus moves in on open and back to the button on close.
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

  const deptHref = (dept: string) =>
    "/shop" + shopStateToQuery({ ...shop, dept, types: [], sizes: [] });

  const railFor = (trailing?: React.ReactNode) => (
    <FilterRail
      cats={new Set(shop.collections)}
      avail={new Set(shop.avail)}
      sizes={new Set(shop.sizes)}
      sizeOptions={sizeOptions}
      maxPrice={shop.maxPrice}
      categoryCounts={categoryCounts}
      activeCount={activeCount}
      onToggleCat={toggle("collections")}
      onToggleAvail={toggle("avail")}
      onToggleSize={toggle("sizes")}
      onMaxPrice={(maxPrice) => update({ maxPrice }, { replace: true })}
      onClear={clearAll}
      trailing={trailing}
    />
  );

  const resultsText = `${list.length} result${list.length === 1 ? "" : "s"}`;

  return (
    <div className={styles.page}>
      {/* Masthead */}
      <section className={styles.masthead}>
        <Kicker style={{ display: "block", marginBottom: 12 }}>
          Shop all — {catalogue.length} pieces
        </Kicker>
        <h1 className={styles.title}>{deptLabel(shop.dept) || "The Collection"}</h1>
      </section>

      {/* Department links: real links, so they open in a new tab and can be shared. */}
      <nav className={styles.deptNav} aria-label="Shop departments">
        <ul className={styles.deptList}>
          {[{ value: "", label: "All" }, ...SM_DEPARTMENTS].map((d) => {
            const on = shop.dept === d.value;
            const count = d.value ? deptCounts[d.value] : catalogue.length;
            return (
              <li key={d.value || "all"}>
                <a
                  href={deptHref(d.value)}
                  className={styles.deptLink}
                  aria-current={on ? "page" : undefined}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault();
                    update({ dept: d.value, types: [], sizes: [] });
                  }}
                >
                  {d.label}
                  {!loading && <span className={styles.deptCount}>{count}</span>}
                </a>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className={styles.layout}>
        {/* Inline (desktop) sticky rail */}
        <aside className={styles.railInline} aria-label="Filters">
          {railFor()}
        </aside>

        {/* Grid column */}
        <div>
          {/* Search */}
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
              type="search"
              value={shop.q}
              onChange={(e) => update({ q: e.target.value }, { replace: true })}
              placeholder="Search products"
              aria-label="Search products"
              maxLength={100}
              className={styles.searchInput}
            />
            {shop.q && (
              <button
                type="button"
                className={styles.searchClear}
                aria-label="Clear search"
                onClick={() => update({ q: "" })}
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>
            )}
          </form>

          {/* Product-type chips for the current department */}
          {typeChips.length > 1 && (
            <div className={styles.chips} role="group" aria-label="Product type">
              {typeChips.map((t) => {
                const on = shop.types.includes(t.value);
                return (
                  <button
                    key={t.value}
                    type="button"
                    className={styles.chip}
                    aria-pressed={on}
                    onClick={() => toggle("types")(t.value)}
                  >
                    {t.label}
                    <span className={styles.chipCount}>{t.count}</span>
                  </button>
                );
              })}
            </div>
          )}

          {/* Mobile filter trigger → drawer */}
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

          {loadError ? (
            <div className={styles.empty}>
              <Kicker style={{ display: "block", marginBottom: 12 }}>
                Couldn&apos;t load the collection
              </Kicker>
              <SMButton variant="outline" onClick={() => window.location.reload()}>
                Retry
              </SMButton>
            </div>
          ) : loading ? (
            <div className={styles.empty}>
              <Kicker>Loading…</Kicker>
            </div>
          ) : list.length === 0 ? (
            <div className={styles.empty}>
              <Kicker style={{ display: "block", marginBottom: 12 }}>
                Nothing matches
              </Kicker>
              {anythingSet && (
                <SMButton variant="outline" onClick={clearAll}>
                  Clear filters
                </SMButton>
              )}
            </div>
          ) : (
            <div className={shop.view === "list" ? styles.list : styles.grid}>
              {list.map((p) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  layout={shop.view}
                  detail={typeLabel(p.type) || undefined}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Mobile drawer / bottom sheet */}
      {drawerOpen && (
        <>
          <button
            type="button"
            className={styles.scrim}
            aria-label="Close filters"
            onClick={closeDrawer}
          />
          <div className={styles.drawer} role="dialog" aria-modal="true" aria-label="Filters">
            {/* One heading row: the rail's own "Filter" title carries the close
                button, so the drawer no longer shows "Filter" twice. */}
            {railFor(
              <button
                ref={closeRef}
                type="button"
                className={styles.drawerClose}
                onClick={closeDrawer}
                aria-label="Close"
              >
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
    </div>
  );
}
