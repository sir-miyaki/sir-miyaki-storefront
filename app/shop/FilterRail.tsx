// Sir Miyaki — Collection (PLP) filter rail. Ported from designs/components/
// collection.jsx (FilterBlock + the rail markup). Category / Availability /
// Max-price + Clear. Pure presentational — state lives in the page.
"use client";

import type { CSSProperties, ReactNode } from "react";
import { Kicker, SMIcon } from "@/components/ui";

export interface FilterBlockOption {
  v: string;
  l: string;
}

const linkBtn: CSSProperties = {
  background: "transparent",
  border: 0,
  color: "var(--primary)",
  fontFamily: "var(--font-mono)",
  fontSize: 11,
  letterSpacing: "0.08em",
  textTransform: "uppercase",
  cursor: "pointer",
  padding: 0,
};

function FilterBlock({
  label,
  options,
  selected,
  onToggle,
  counts,
}: {
  label: string;
  options: FilterBlockOption[];
  selected: Set<string>;
  onToggle: (v: string) => void;
  counts?: Record<string, number>;
}) {
  return (
    <div
      style={{
        marginBottom: 22,
        paddingBottom: 20,
        borderBottom: "1px solid var(--border-default)",
      }}
    >
      <Kicker style={{ display: "block", marginBottom: 12 }}>{label}</Kicker>
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {options.map((o) => {
          const on = selected.has(o.v);
          return (
            <label
              key={o.v}
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                // 44px min hit target for touch
                minHeight: 44,
                cursor: "pointer",
              }}
            >
              <span
                style={{
                  width: 16,
                  height: 16,
                  flexShrink: 0,
                  border: `1px solid ${on ? "var(--primary)" : "var(--border-strong)"}`,
                  background: on ? "var(--primary)" : "transparent",
                  borderRadius: "var(--radius-sm)",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                {on && <SMIcon name="check" size={12} color="var(--fg-on-primary)" />}
              </span>
              <input
                type="checkbox"
                checked={on}
                onChange={() => onToggle(o.v)}
                aria-label={o.l}
                style={{ position: "absolute", opacity: 0, width: 0, height: 0 }}
              />
              <span
                style={{
                  flex: 1,
                  fontFamily: "var(--font-sans)",
                  fontSize: 13,
                  color: "var(--fg-body)",
                }}
              >
                {o.l}
              </span>
              {counts && (
                <span
                  style={{
                    fontFamily: "var(--font-mono)",
                    fontSize: 11,
                    color: "var(--fg-muted)",
                  }}
                >
                  {counts[o.v]}
                </span>
              )}
            </label>
          );
        })}
      </div>
    </div>
  );
}

export interface FilterRailProps {
  cats: Set<string>;
  avail: Set<string>;
  maxPrice: number;
  categoryCounts: Record<string, number>;
  activeCount: number;
  onToggleCat: (v: string) => void;
  onToggleAvail: (v: string) => void;
  onMaxPrice: (v: number) => void;
  onClear: () => void;
  /** Extra control at the end of the heading row (the mobile drawer's close). */
  trailing?: ReactNode;
}

export function FilterRail({
  cats,
  avail,
  maxPrice,
  categoryCounts,
  activeCount,
  onToggleCat,
  onToggleAvail,
  onMaxPrice,
  onClear,
  trailing,
}: FilterRailProps) {
  return (
    <div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 18,
        }}
      >
        <Kicker>Filter{activeCount > 0 ? ` · ${activeCount}` : ""}</Kicker>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {activeCount > 0 && (
            <button type="button" onClick={onClear} style={linkBtn}>
              Clear
            </button>
          )}
          {trailing}
        </div>
      </div>

      <FilterBlock
        label="Category"
        options={[
          { v: "drop002", l: "Drop 002" },
          { v: "core", l: "Core" },
          { v: "access", l: "Accessories" },
        ]}
        selected={cats}
        onToggle={onToggleCat}
        counts={categoryCounts}
      />

      <FilterBlock
        label="Availability"
        options={[
          { v: "instock", l: "In stock" },
          { v: "soldout", l: "Sold out" },
        ]}
        selected={avail}
        onToggle={onToggleAvail}
      />

      <div style={{ marginBottom: 20 }}>
        <Kicker style={{ display: "block", marginBottom: 12 }}>Max price</Kicker>
        <input
          type="range"
          min="450"
          max="3000"
          step="50"
          value={maxPrice}
          onChange={(e) => onMaxPrice(+e.target.value)}
          aria-label="Maximum price"
          style={{ width: "100%", accentColor: "var(--primary)" }}
        />
        <div
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: 12,
            color: "var(--fg-heading)",
            marginTop: 6,
          }}
        >
          Up to R{maxPrice.toLocaleString("en-ZA")}
        </div>
      </div>
    </div>
  );
}

export default FilterRail;
