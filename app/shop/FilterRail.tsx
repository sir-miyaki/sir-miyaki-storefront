// Shop filter rail. Ported from designs/components/collection.jsx (FilterBlock +
// the rail markup). Collection / Availability / Size / Max price + Clear.
// Pure presentational — state lives in the page (and the page's URL).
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
  /** Selected collection buckets (drop002 / core / access). */
  cats: Set<string>;
  avail: Set<string>;
  /** Selected sizes. */
  sizes?: Set<string>;
  /** Sizes on offer in the current view, in picker order. */
  sizeOptions?: string[];
  maxPrice: number;
  categoryCounts: Record<string, number>;
  activeCount: number;
  onToggleCat: (v: string) => void;
  onToggleAvail: (v: string) => void;
  onToggleSize?: (v: string) => void;
  onMaxPrice: (v: number) => void;
  onClear: () => void;
  /** Extra control at the end of the heading row (the mobile drawer's close). */
  trailing?: ReactNode;
  /** The Collection block's options; the shop's own by default, empty hides the block. */
  collectionOptions?: FilterBlockOption[];
  /** The price slider's range and label; the shop's own (whole rand) by default. */
  price?: PriceRange;
}

export interface PriceRange {
  min: number;
  max: number;
  step: number;
  /** How a price reads ("R1,500"). */
  format: (amount: number) => string;
}

const SHOP_COLLECTIONS: FilterBlockOption[] = [
  { v: "drop002", l: "Drop 002" },
  { v: "core", l: "Core" },
  { v: "access", l: "Accessories" },
];

const SHOP_PRICE: PriceRange = {
  min: 450,
  max: 3000,
  step: 50,
  format: (amount) => `R${amount.toLocaleString("en-ZA")}`,
};

export function FilterRail({
  cats,
  avail,
  sizes,
  sizeOptions = [],
  maxPrice,
  categoryCounts,
  activeCount,
  onToggleCat,
  onToggleAvail,
  onToggleSize,
  onMaxPrice,
  onClear,
  trailing,
  collectionOptions = SHOP_COLLECTIONS,
  price = SHOP_PRICE,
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

      {collectionOptions.length > 0 && (
        <FilterBlock
          label="Collection"
          options={collectionOptions}
          selected={cats}
          onToggle={onToggleCat}
          counts={categoryCounts}
        />
      )}

      <FilterBlock
        label="Availability"
        options={[
          { v: "instock", l: "In stock" },
          { v: "soldout", l: "Sold out" },
        ]}
        selected={avail}
        onToggle={onToggleAvail}
      />

      {onToggleSize && sizeOptions.length > 0 && (
        <SizeBlock options={sizeOptions} selected={sizes ?? new Set()} onToggle={onToggleSize} />
      )}

      <div style={{ marginBottom: 20 }}>
        <Kicker style={{ display: "block", marginBottom: 12 }}>Max price</Kicker>
        <input
          type="range"
          min={String(price.min)}
          max={String(price.max)}
          step={String(price.step)}
          value={maxPrice}
          onChange={(e) => onMaxPrice(+e.target.value)}
          aria-label="Maximum price"
          aria-valuetext={`Up to ${price.format(maxPrice)}`}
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
          Up to {price.format(maxPrice)}
        </div>
      </div>
    </div>
  );
}

/** Size picker: a wrap of square toggles (44px targets), one per size on offer. */
function SizeBlock({
  options,
  selected,
  onToggle,
}: {
  options: string[];
  selected: Set<string>;
  onToggle: (v: string) => void;
}) {
  return (
    <div
      style={{
        marginBottom: 22,
        paddingBottom: 20,
        borderBottom: "1px solid var(--border-default)",
      }}
    >
      <Kicker style={{ display: "block", marginBottom: 12 }}>Size</Kicker>
      <div role="group" aria-label="Size" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {options.map((size) => {
          const on = selected.has(size);
          return (
            <button
              key={size}
              type="button"
              aria-pressed={on}
              aria-label={`Size ${size}`}
              onClick={() => onToggle(size)}
              style={{
                minWidth: 44,
                minHeight: 44,
                padding: "0 10px",
                border: `1px solid ${on ? "var(--primary)" : "var(--border-strong)"}`,
                background: on ? "var(--primary)" : "transparent",
                color: on ? "var(--fg-on-primary)" : "var(--fg-heading)",
                borderRadius: "var(--radius-sm)",
                fontFamily: "var(--font-mono)",
                fontSize: 11,
                letterSpacing: "0.04em",
                cursor: "pointer",
              }}
            >
              {size}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default FilterRail;
