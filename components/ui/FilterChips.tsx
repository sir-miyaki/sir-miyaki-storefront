// Sir Miyaki — canonical "pick one category" filter row.
// Ported from designs/components/commerce.jsx. Data-driven: pass options from a
// data source, never hardcode.
"use client";

export interface FilterOption {
  value: string;
  label: string;
  count?: number;
}

export interface FilterChipsProps {
  options: Array<FilterOption | string>;
  value: string;
  onChange: (value: string) => void;
  size?: "sm" | "md";
}

export function FilterChips({ options, value, onChange, size = "md" }: FilterChipsProps) {
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }} role="tablist">
      {options.map((opt) => {
        const o: FilterOption = typeof opt === "string" ? { value: opt, label: opt } : opt;
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(o.value)}
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: size === "sm" ? 10 : 11,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              padding: size === "sm" ? "6px 12px" : "8px 14px",
              borderRadius: "var(--radius-sm)",
              background: on ? "var(--fg-heading)" : "transparent",
              color: on ? "var(--bg-page)" : "var(--fg-muted)",
              border: `1px solid ${on ? "var(--fg-heading)" : "var(--border-strong)"}`,
              cursor: "pointer",
              transition: "all 150ms",
              whiteSpace: "nowrap",
            }}
          >
            {o.label}
            {typeof o.count === "number" ? ` (${o.count})` : ""}
          </button>
        );
      })}
    </div>
  );
}

export default FilterChips;
