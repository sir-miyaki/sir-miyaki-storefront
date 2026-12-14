// Kgosi — announcement bar. Ported from designs/components/storefront.jsx.
// The shop's own line is the default; other sites pass their own.
import type { ReactNode } from "react";
import { Kicker } from "../ui/Kicker";

export const SHOP_ANNOUNCEMENT = "Drop 002 — Shadow Cell · Friday 18:00 SAST · Free shipping over R1500";

export function AnnouncementBar({ children = SHOP_ANNOUNCEMENT }: { children?: ReactNode }) {
  return (
    <div
      style={{
        background: "var(--primary)",
        color: "var(--fg-on-primary)",
        textAlign: "center",
        padding: "7px 16px",
      }}
    >
      <Kicker color="var(--fg-on-primary)" style={{ fontSize: 10 }}>
        {children}
      </Kicker>
    </div>
  );
}

export default AnnouncementBar;
