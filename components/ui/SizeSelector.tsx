// Sir Miyaki — size selector with per-size stock state.
// Ported from designs/components/commerce.jsx. Sold-out sizes are disabled +
// crossed out; low stock (<=3) shows a dot + "Only N left" line.
"use client";

import { Kicker } from "./Kicker";
import type { SMSize } from "./types";

export interface SizeSelectorProps {
  sizes: SMSize[];
  value?: string;
  onChange: (label: string) => void;
}

export function SizeSelector({ sizes, value, onChange }: SizeSelectorProps) {
  const selected = value ? sizes.find((s) => s.label === value) : undefined;
  const showLowLine = selected && selected.stock > 0 && selected.stock <= 3;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <Kicker>Select size</Kicker>
        <a
          href="#"
          onClick={(e) => e.preventDefault()}
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            color: "var(--fg-muted)",
            textDecoration: "underline",
            textUnderlineOffset: 3,
          }}
        >
          Size guide
        </a>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {sizes.map((s) => {
          const soldOut = s.stock === 0;
          const low = s.stock > 0 && s.stock <= 3;
          const active = value === s.label;
          return (
            <button
              key={s.label}
              type="button"
              disabled={soldOut}
              onClick={() => onChange(s.label)}
              style={{
                position: "relative",
                minWidth: 52,
                height: 48,
                padding: "0 14px",
                fontFamily: "var(--font-mono)",
                fontSize: 13,
                fontWeight: 500,
                background: active ? "var(--fg-heading)" : "transparent",
                color: soldOut
                  ? "var(--fg-muted)"
                  : active
                    ? "var(--bg-page)"
                    : "var(--fg-heading)",
                border: `1px solid ${active ? "var(--fg-heading)" : "var(--border-strong)"}`,
                borderRadius: "var(--radius-sm)",
                cursor: soldOut ? "not-allowed" : "pointer",
                transition: "all 150ms",
                overflow: "hidden",
              }}
            >
              {s.label}
              {soldOut && (
                <span style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
                  <svg
                    width="100%"
                    height="100%"
                    style={{ position: "absolute", inset: 0 }}
                    preserveAspectRatio="none"
                  >
                    <line
                      x1="0"
                      y1="100%"
                      x2="100%"
                      y2="0"
                      stroke="var(--border-strong)"
                      strokeWidth="1"
                    />
                  </svg>
                </span>
              )}
              {low && !active && (
                <span
                  style={{
                    position: "absolute",
                    top: 3,
                    right: 4,
                    width: 5,
                    height: 5,
                    borderRadius: "50%",
                    background: "var(--primary)",
                  }}
                />
              )}
            </button>
          );
        })}
      </div>
      {showLowLine && selected && (
        <Kicker color="var(--primary)">
          Only {selected.stock} left in {selected.label}
        </Kicker>
      )}
    </div>
  );
}

export default SizeSelector;
