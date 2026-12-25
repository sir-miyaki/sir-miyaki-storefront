// The tabs along the top of the owner's Settings (designs OS-details and the
// Plan tab, FP-*): one row that scrolls sideways on a phone, the current tab
// in the frame's main colour with a 2px line under it. Values from the designs.
import type { CSSProperties } from "react";

export interface SettingsTab {
  label: string;
  href: string;
}

const tab: CSSProperties = {
  flexShrink: 0,
  padding: "12px 14px",
  minHeight: 44,
  boxSizing: "border-box",
  fontSize: 14,
  textDecoration: "none",
  color: "#3A4740",
  borderBottom: "2px solid transparent",
  fontWeight: 400,
};
const on: CSSProperties = { ...tab, color: "var(--frame-primary)", borderBottom: "2px solid var(--frame-primary)", fontWeight: 600 };

export function SettingsTabs({ tabs, current }: { tabs: SettingsTab[]; current: string }) {
  return (
    <nav aria-label="Settings" style={{ display: "flex", gap: 4, overflowX: "auto", borderBottom: "1px solid #DDD2BE" }}>
      {tabs.map((t) => {
        const here = t.label === current;
        return (
          <a key={t.label} href={t.href} aria-current={here ? "page" : undefined} style={here ? on : tab}>
            {t.label}
          </a>
        );
      })}
    </nav>
  );
}
