// Sir Miyaki — drop countdown, mono digits, teaser→live at zero.
// Ported from designs/components/commerce.jsx. Client component (interval tick).
"use client";

import { useEffect, useState } from "react";
import { Kicker } from "./Kicker";

export interface DropCountdownProps {
  /** Target timestamp (ms epoch). */
  target: number;
  label?: string;
  compact?: boolean;
}

const pad = (n: number) => String(n).padStart(2, "0");

function Unit({ v, u, compact }: { v: number; u: string; compact: boolean }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
      <span
        style={{
          fontFamily: "var(--font-mono)",
          fontSize: compact ? 22 : 40,
          fontWeight: 500,
          color: "var(--fg-heading)",
          lineHeight: 1,
          letterSpacing: "-0.02em",
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {pad(v)}
      </span>
      <span
        style={{
          fontFamily: "var(--font-mono)",
          fontSize: 9,
          letterSpacing: "0.2em",
          color: "var(--fg-muted)",
          textTransform: "uppercase",
        }}
      >
        {u}
      </span>
    </div>
  );
}

function Sep({ compact }: { compact: boolean }) {
  return (
    <span
      style={{
        fontFamily: "var(--font-mono)",
        fontSize: compact ? 22 : 40,
        color: "var(--fg-muted)",
        lineHeight: 1,
        opacity: 0.4,
      }}
    >
      :
    </span>
  );
}

export function DropCountdown({
  target,
  label = "Drop 002 — Shadow Cell",
  compact = false,
}: DropCountdownProps) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const diff = Math.max(0, target - now);
  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  const s = Math.floor((diff % 60000) / 1000);
  const live = diff === 0;

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        gap: compact ? 8 : 14,
        alignItems: "flex-start",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span
          style={{
            width: 7,
            height: 7,
            borderRadius: "50%",
            background: live ? "var(--primary)" : "var(--fg-muted)",
            boxShadow: live ? "0 0 0 3px rgba(183,28,28,0.25)" : "none",
          }}
        />
        <Kicker color={live ? "var(--primary)" : "var(--fg-muted)"}>
          {live ? "Live now" : label}
        </Kicker>
      </div>
      {!live ? (
        <div style={{ display: "flex", gap: compact ? 14 : 22, alignItems: "flex-start" }}>
          <Unit v={d} u="Days" compact={compact} />
          <Sep compact={compact} />
          <Unit v={h} u="Hrs" compact={compact} />
          <Sep compact={compact} />
          <Unit v={m} u="Min" compact={compact} />
          <Sep compact={compact} />
          <Unit v={s} u="Sec" compact={compact} />
        </div>
      ) : (
        <div
          style={{
            fontFamily: "var(--font-display)",
            fontSize: compact ? 28 : 44,
            color: "var(--fg-heading)",
            lineHeight: 1,
          }}
        >
          Available now
        </div>
      )}
    </div>
  );
}

export default DropCountdown;
