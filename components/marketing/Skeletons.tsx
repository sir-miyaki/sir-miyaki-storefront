// Placeholders in the shape of the original pieces, so a visitor sees the
// page's frame straight away instead of a blank wait or a spinner.
import type { CSSProperties } from "react";
import gridStyles from "@/app/(home)/ProductGrid.module.css";
import { MarketingShell } from "./MarketingShell";
import { SECTION_STYLE } from "./Sections";
import styles from "./skeletons.module.css";

function Bar({ width, height, style }: { width: number | string; height: number; style?: CSSProperties }) {
  return <span className={styles.block} style={{ width, height, ...style }} />;
}

/** The demo stores grid while the stores load: heading, then three cards. */
export function DemoStoreGridSkeleton() {
  return (
    <section
      id="demo-stores"
      style={SECTION_STYLE}
      aria-busy="true"
      aria-label="Demo stores, loading"
      data-skeleton="demo-stores"
    >
      <div style={{ marginBottom: 32 }}>
        <Bar width={140} height={11} style={{ marginBottom: 14 }} />
        <Bar width="min(420px, 80%)" height={38} />
      </div>
      <div className={gridStyles.grid}>
        {[0, 1, 2].map((i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <span className={`${styles.block} ${styles.card}`} />
            <Bar width="60%" height={13} />
            <Bar width="40%" height={10} />
          </div>
        ))}
      </div>
    </section>
  );
}

/** A page's masthead and first rows while the page loads, inside the real chrome. */
export function MarketingPageSkeleton() {
  return (
    <MarketingShell>
      <section
        aria-busy="true"
        aria-label="Loading"
        data-skeleton="page"
        style={{
          padding: "56px var(--gutter) 32px",
          borderBottom: "1px solid var(--border-default)",
          maxWidth: 1100,
          margin: "0 auto",
        }}
      >
        <Bar width={90} height={11} style={{ marginBottom: 14 }} />
        <Bar width="min(520px, 85%)" height={64} />
        <Bar width="min(480px, 75%)" height={15} style={{ marginTop: 16 }} />
      </section>
      <section style={{ padding: "32px var(--gutter) 80px", maxWidth: 720, margin: "0 auto" }}>
        {[0, 1, 2].map((i) => (
          <div key={i} style={{ padding: "24px 0", borderBottom: "1px solid var(--border-default)" }}>
            <Bar width="45%" height={24} style={{ marginBottom: 10 }} />
            <Bar width="90%" height={15} />
          </div>
        ))}
      </section>
    </MarketingShell>
  );
}
