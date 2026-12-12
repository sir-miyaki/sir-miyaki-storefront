// Sir Miyaki — stock / status tag. Ported from designs/components/commerce.jsx.
import type { ReactNode } from "react";

export type TagTone = "default" | "voltage" | "soft" | "live";

export interface TagProps {
  children: ReactNode;
  tone?: TagTone;
}

export function Tag({ children, tone = "default" }: TagProps) {
  const tones: Record<TagTone, { bg: string; fg: string; bd: string }> = {
    default: { bg: "transparent", fg: "var(--fg-body)", bd: "var(--border-strong)" },
    voltage: { bg: "var(--primary)", fg: "var(--fg-on-primary)", bd: "var(--primary)" },
    soft: { bg: "var(--bg-raised)", fg: "var(--fg-body)", bd: "transparent" },
    live: { bg: "transparent", fg: "var(--primary)", bd: "var(--primary)" },
  };
  const t = tones[tone];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        fontFamily: "var(--font-mono)",
        fontSize: 10,
        fontWeight: 500,
        letterSpacing: "0.12em",
        textTransform: "uppercase",
        padding: "4px 8px",
        borderRadius: "var(--radius-sm)",
        background: t.bg,
        color: t.fg,
        border: `1px solid ${t.bd}`,
      }}
    >
      {children}
    </span>
  );
}

export default Tag;
