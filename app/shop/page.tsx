// Sir Miyaki — Collection (PLP), route `/shop`. Ported from
// designs/components/collection.jsx (CollectionPage + FilterBlock). Browse +
// filter the full catalogue, mobile-first. Binds to SM_API.getProducts() (the
// integration seam; spec 0023 swaps the mock body for a real fetch). All
// availability / max-price / sort / multi-category filtering stays client-side
// over the fetched list (per spec 0014 Out of scope).
"use client";

import { useEffect, useMemo, useState } from "react";
import { ProductCard, Kicker, SMButton } from "@/components/ui";
import { SM_API, categoryOf, type SMProduct } from "@/lib/sm-api";
import { FilterRail } from "./FilterRail";
import styles from "./Collection.module.css";

export default function CollectionPage() {
  const [catalogue, setCatalogue] = useState<SMProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [cats, setCats] = useState<Set<string>>(new Set());
  const [avail, setAvail] = useState<Set<string>>(new Set());
  const [maxPrice, setMaxPrice] = useState(3000);
  const [sort, setSort] = useState("featured");
  const [drawerOpen, setDrawerOpen] = useState(false);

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

  const toggle =
    (setter: React.Dispatch<React.SetStateAction<Set<string>>>) => (val: string) =>
      setter((prev) => {
        const s = new Set(prev);
        if (s.has(val)) s.delete(val);
        else s.add(val);
        return s;
      });

  const clearAll = () => {
    setCats(new Set());
    setAvail(new Set());
    setMaxPrice(3000);
  };

  // Category counts — same buckets the prototype/`withCounts` produce.
  const categoryCounts = useMemo(
    () => ({
      drop002: catalogue.filter((p) => categoryOf(p) === "drop002").length,
      core: catalogue.filter((p) => categoryOf(p) === "core").length,
      access: catalogue.filter((p) => categoryOf(p) === "access").length,
    }),
    [catalogue],
  );

  // Filter + sort — verbatim logic from collection.jsx.
  const list = useMemo(() => {
    let out = catalogue.filter((p) => {
      if (cats.size && !cats.has(categoryOf(p))) return false;
      if (avail.has("instock") && p.soldOut) return false;
      if (avail.has("soldout") && !p.soldOut) return false;
      if (p.price > maxPrice) return false;
      return true;
    });
    out = [...out].sort((a, b) => {
      if (sort === "low") return a.price - b.price;
      if (sort === "high") return b.price - a.price;
      if (sort === "name") return a.name.localeCompare(b.name);
      return 0;
    });
    return out;
  }, [catalogue, cats, avail, maxPrice, sort]);

  const activeCount = cats.size + avail.size + (maxPrice < 3000 ? 1 : 0);

  const railFor = (trailing?: React.ReactNode) => (
    <FilterRail
      cats={cats}
      avail={avail}
      maxPrice={maxPrice}
      categoryCounts={categoryCounts}
      activeCount={activeCount}
      onToggleCat={toggle(setCats)}
      onToggleAvail={toggle(setAvail)}
      onMaxPrice={setMaxPrice}
      onClear={clearAll}
      trailing={trailing}
    />
  );

  return (
    <div className={styles.page}>
      {/* Masthead */}
      <section className={styles.masthead}>
        <Kicker style={{ display: "block", marginBottom: 12 }}>
          Shop all — {catalogue.length} pieces
        </Kicker>
        <h1 className={styles.title}>The Collection</h1>
      </section>

      <div className={styles.layout}>
        {/* Inline (desktop) sticky rail */}
        <aside className={styles.railInline}>{railFor()}</aside>

        {/* Grid column */}
        <div>
          {/* Mobile filter trigger → drawer */}
          <button
            type="button"
            className={styles.filterToggle}
            onClick={() => setDrawerOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={drawerOpen}
          >
            Filter{activeCount > 0 ? ` · ${activeCount}` : ""}
          </button>

          <div className={styles.toolbar}>
            <Kicker>
              {list.length} result{list.length === 1 ? "" : "s"}
            </Kicker>
            <label className={styles.sortLabel}>
              <Kicker style={{ fontSize: 10 }}>Sort</Kicker>
              <select
                value={sort}
                onChange={(e) => setSort(e.target.value)}
                aria-label="Sort"
                className={styles.sortSelect}
              >
                <option value="featured">Featured</option>
                <option value="low">Price · low to high</option>
                <option value="high">Price · high to low</option>
                <option value="name">Name · A–Z</option>
              </select>
            </label>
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
              <SMButton variant="outline" onClick={clearAll}>
                Clear filters
              </SMButton>
            </div>
          ) : (
            <div className={styles.grid}>
              {list.map((p) => (
                <ProductCard key={p.id} product={p} />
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
            onClick={() => setDrawerOpen(false)}
          />
          <div className={styles.drawer} role="dialog" aria-label="Filters">
            {/* One heading row: the rail's own "Filter" title carries the close
                button, so the drawer no longer shows "Filter" twice. */}
            {railFor(
              <button
                type="button"
                className={styles.drawerClose}
                onClick={() => setDrawerOpen(false)}
                aria-label="Close"
              >
                <span className="material-symbols-outlined" aria-hidden="true">
                  close
                </span>
              </button>,
            )}
            <div className={styles.drawerDone}>
              <SMButton variant="solid" full onClick={() => setDrawerOpen(false)}>
                Show {list.length} result{list.length === 1 ? "" : "s"}
              </SMButton>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
