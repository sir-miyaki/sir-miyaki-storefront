// Sir Miyaki — spotlight search overlay (README §12). Verbatim port of
// SearchOverlay from designs/components/conversion.jsx: a blurred full-screen
// scrim, a display-type query input, suggestion chips while empty, and a
// results list (thumb · name · collection · price) once the query matches.
// Matching is name + collection, case-insensitive (BACKEND.md §3.8).
//
// The prototype toggled this from the header via an `open` prop and closed on
// Escape / backdrop click. Because the shared app shell is frozen for this spec,
// the overlay is mounted from its own /search route instead: it is always open
// and `onClose` routes back. The product pool is fetched through the SM_API seam
// so it stays swappable for the real /api/products fetch in spec 0023.
//
// Responsive: full-width column at the ~360px base, capped at 680px from 460px
// up; results scroll within the viewport.
"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SMIcon, Kicker, Price } from "@/components/ui";
import type { SMProduct } from "@/lib/sm-api";

const SUGGESTIONS = ["Shadow Cell", "Hoodie", "Cargo", "Accessories", "Drop 002"];

export interface SearchOverlayProps {
  /** Product pool to search (fetched via SM_API at the route level). */
  pool: SMProduct[];
}

export function SearchOverlay({ pool }: SearchOverlayProps) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const close = () => router.back();

  // Focus the input on mount (matches the prototype's open effect).
  useEffect(() => {
    const t = setTimeout(() => inputRef.current?.focus(), 0);
    return () => clearTimeout(t);
  }, []);

  // Escape closes the overlay.
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const query = q.trim();
  const results = useMemo(
    () =>
      query
        ? pool.filter(
            (p) =>
              p.name.toLowerCase().includes(query.toLowerCase()) ||
              p.collection.toLowerCase().includes(query.toLowerCase()),
          )
        : [],
    [pool, query],
  );

  const openProduct = (p: SMProduct) => {
    router.push(`/product/${p.id}`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search"
      onClick={close}
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 80,
        background: "color-mix(in srgb, var(--bg-page) 88%, transparent)",
        backdropFilter: "blur(8px)",
        WebkitBackdropFilter: "blur(8px)",
        display: "flex",
        justifyContent: "center",
        paddingTop: "10vh",
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: "100%", maxWidth: 680, padding: "0 24px" }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            borderBottom: "1px solid var(--border-strong)",
            paddingBottom: 16,
          }}
        >
          <SMIcon name="search" size={22} color="var(--fg-muted)" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search the collection…"
            aria-label="Search the collection"
            style={{
              flex: 1,
              border: 0,
              outline: 0,
              background: "transparent",
              color: "var(--fg-heading)",
              fontFamily: "var(--font-display)",
              fontSize: 28,
            }}
          />
          <button
            onClick={close}
            aria-label="Close search"
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 44,
              height: 44,
              background: "transparent",
              border: 0,
              color: "var(--fg-muted)",
              cursor: "pointer",
            }}
          >
            <SMIcon name="close" size={22} />
          </button>
        </div>

        {!query ? (
          <div style={{ paddingTop: 24 }}>
            <Kicker style={{ display: "block", marginBottom: 14 }}>Popular</Kicker>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => setQ(s)}
                  style={{
                    minHeight: 44,
                    padding: "6px 12px",
                    borderRadius: "var(--radius-pill)",
                    border: "1px solid var(--border-strong)",
                    background: "transparent",
                    color: "var(--fg-body)",
                    fontFamily: "var(--font-mono)",
                    fontSize: 12,
                    cursor: "pointer",
                  }}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div style={{ paddingTop: 20, maxHeight: "60vh", overflow: "auto" }}>
            <Kicker style={{ display: "block", marginBottom: 14 }}>
              {results.length} result{results.length === 1 ? "" : "s"}
            </Kicker>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {results.map((p) => (
                <a
                  key={p.id}
                  href={`/product/${p.id}`}
                  onClick={(e) => {
                    e.preventDefault();
                    openProduct(p);
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 14,
                    padding: "10px 8px",
                    minHeight: 44,
                    borderRadius: "var(--radius-sm)",
                    textDecoration: "none",
                  }}
                  onMouseEnter={(e) =>
                    (e.currentTarget.style.background = "var(--bg-raised)")
                  }
                  onMouseLeave={(e) =>
                    (e.currentTarget.style.background = "transparent")
                  }
                >
                  <div
                    style={{
                      width: 44,
                      height: 56,
                      borderRadius: "var(--radius-sm)",
                      overflow: "hidden",
                      background: "var(--bg-raised)",
                      flexShrink: 0,
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={p.image}
                      alt=""
                      style={{ width: "100%", height: "100%", objectFit: "cover" }}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <div
                      style={{
                        fontFamily: "var(--font-sans)",
                        fontSize: 14,
                        fontWeight: 600,
                        color: "var(--fg-heading)",
                      }}
                    >
                      {p.name}
                    </div>
                    <Kicker style={{ fontSize: 10 }}>{p.collection}</Kicker>
                  </div>
                  <Price amount={p.price} size={13} />
                </a>
              ))}
              {results.length === 0 && (
                <Kicker style={{ padding: "24px 0" }}>No matches for &quot;{query}&quot;</Kicker>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default SearchOverlay;
