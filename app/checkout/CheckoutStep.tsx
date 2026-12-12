// Sir Miyaki — Checkout step + field atoms (spec 0017).
// Ported verbatim from CheckoutStep + CheckoutField in
// designs/components/checkout.jsx. Semantic tokens only; the active error border
// uses --primary (the prototype's voltage), and inline error text is mono.
"use client";

import type { ReactNode } from "react";
import { Kicker, SMIcon } from "@/components/ui";
import styles from "./Checkout.module.css";

export interface CheckoutFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  type?: string;
  error?: string;
  half?: boolean;
  autoComplete?: string;
}

export function CheckoutField({
  label,
  value,
  onChange,
  placeholder,
  type = "text",
  error,
  half = false,
  autoComplete,
}: CheckoutFieldProps) {
  return (
    <label
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 7,
        flex: half ? "1 1 0" : "1 1 100%",
        minWidth: half ? 0 : "100%",
      }}
    >
      <Kicker style={{ fontSize: 10 }}>{label}</Kicker>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        aria-invalid={error ? true : undefined}
        style={{
          height: 46,
          padding: "0 14px",
          background: "var(--bg-surface)",
          border: `1px solid ${error ? "var(--primary)" : "var(--border-strong)"}`,
          borderRadius: "var(--radius-sm)",
          color: "var(--fg-heading)",
          fontFamily: "var(--font-sans)",
          fontSize: 14,
          outline: "none",
        }}
      />
      {error && (
        <span style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--primary)" }}>
          {error}
        </span>
      )}
    </label>
  );
}

export interface CheckoutStepProps {
  n: string;
  title: string;
  children: ReactNode;
  done?: boolean;
  active?: boolean;
  onEdit?: () => void;
}

export function CheckoutStep({ n, title, children, done, active, onEdit }: CheckoutStepProps) {
  return (
    <div style={{ borderBottom: "1px solid var(--border-default)", padding: "24px 0" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: active ? 20 : 0 }}>
        <span
          style={{
            width: 26,
            height: 26,
            borderRadius: "50%",
            border: `1px solid ${active || done ? "var(--fg-heading)" : "var(--border-strong)"}`,
            background: done ? "var(--fg-heading)" : "transparent",
            color: done ? "var(--bg-page)" : active ? "var(--fg-heading)" : "var(--fg-muted)",
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            fontFamily: "var(--font-mono)",
            fontSize: 12,
            flexShrink: 0,
          }}
        >
          {done ? <SMIcon name="check" size={14} /> : n}
        </span>
        <h3
          style={{
            fontFamily: "var(--font-display)",
            fontSize: 24,
            color: active || done ? "var(--fg-heading)" : "var(--fg-muted)",
            margin: 0,
            flex: 1,
          }}
        >
          {title}
        </h3>
        {done && !active && (
          <button
            type="button"
            onClick={onEdit}
            style={{
              background: "transparent",
              border: 0,
              color: "var(--fg-muted)",
              cursor: "pointer",
              fontFamily: "var(--font-mono)",
              fontSize: 11,
              letterSpacing: "0.08em",
              textTransform: "uppercase",
              minHeight: 44,
              padding: "0 4px",
            }}
          >
            Edit
          </button>
        )}
      </div>
      {active && <div className={styles.stepBody}>{children}</div>}
    </div>
  );
}
