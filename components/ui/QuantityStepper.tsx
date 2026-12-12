// Sir Miyaki — quantity stepper. Ported from designs/components/commerce.jsx.
"use client";

import { SMIcon } from "./SMIcon";

export interface QuantityStepperProps {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
}

export function QuantityStepper({ value, onChange, min = 1, max = 9 }: QuantityStepperProps) {
  const clamp = (n: number) => Math.min(max, Math.max(min, n));
  const stepBtn = {
    width: 40,
    height: "100%" as const,
    background: "transparent",
    border: 0,
    color: "var(--fg-body)",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
  };
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        border: "1px solid var(--border-strong)",
        borderRadius: "var(--radius-sm)",
        height: 44,
      }}
    >
      <button
        type="button"
        aria-label="Decrease quantity"
        onClick={() => onChange(clamp(value - 1))}
        style={stepBtn}
      >
        <SMIcon name="remove" size={16} />
      </button>
      <span
        style={{
          fontFamily: "var(--font-mono)",
          fontSize: 14,
          color: "var(--fg-heading)",
          width: 36,
          textAlign: "center",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {value}
      </span>
      <button
        type="button"
        aria-label="Increase quantity"
        onClick={() => onChange(clamp(value + 1))}
        style={stepBtn}
      >
        <SMIcon name="add" size={16} />
      </button>
    </div>
  );
}

export default QuantityStepper;
