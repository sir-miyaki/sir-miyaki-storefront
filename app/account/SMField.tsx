// Sir Miyaki — shared form field (mono label, square input).
// Verbatim port of SMField from designs/components/account.jsx. Semantic tokens
// only; the input is 46px tall (the prototype height) and labels are mono Kickers.
"use client";

import type { CSSProperties } from "react";
import { Kicker } from "@/components/ui";

export interface SMFieldProps {
  label: string;
  type?: string;
  value?: string;
  onChange?: (value: string) => void;
  placeholder?: string;
  full?: boolean;
  /** Native autoComplete hint (e.g. "email", "current-password"). */
  autoComplete?: string;
  required?: boolean;
  name?: string;
}

export function SMField({
  label,
  type = "text",
  value,
  onChange,
  placeholder,
  full = true,
  autoComplete,
  required,
  name,
}: SMFieldProps) {
  const inputStyle: CSSProperties = {
    height: 46,
    padding: "0 14px",
    background: "var(--bg-surface)",
    border: "1px solid var(--border-strong)",
    borderRadius: "var(--radius-sm)",
    color: "var(--fg-heading)",
    fontFamily: "var(--font-sans)",
    fontSize: 14,
    outline: "none",
  };
  return (
    <label
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 7,
        width: full ? "100%" : "auto",
      }}
    >
      <Kicker style={{ fontSize: 10 }}>{label}</Kicker>
      <input
        type={type}
        name={name}
        value={value || ""}
        onChange={(e) => onChange?.(e.target.value)}
        placeholder={placeholder}
        autoComplete={autoComplete}
        required={required}
        style={inputStyle}
      />
    </label>
  );
}

export default SMField;
