// Kgosi demo stores on the Kgosi home page, in the original shop's collection
// grid: the same heading, kind chips with counts, and 1/2/3-up grid
// (app/(home)/ProductGrid). Each card is the original ProductCard's layout,
// photo swap on hover included; the price slot reads "Visit store" because a
// store has no price of its own.
"use client";

import { useMemo, useRef, useState } from "react";
import { Reveal } from "@/components/motion";
import { FilterChips, Kicker, Tag } from "@/components/ui";
import gridStyles from "@/app/(home)/ProductGrid.module.css";
import { BODY_STYLE, SECTION_STYLE, SectionHead } from "./Sections";

export interface MarketingDemo {
  slug: string;
  name: string;
  kind: string;
  tagline: string;
  /** The store's first product photo, if it has one. */
  image?: string;
  /** A second photo shown on hover, as product cards do. */
  hoverImage?: string;
}

function DemoStoreCard({ demo }: { demo: MarketingDemo }) {
  const [hover, setHover] = useState(false);
  // On phones a tap fires mouseenter too; a tap should open the store.
  const touched = useRef(false);
  const photo = hover && demo.hoverImage ? demo.hoverImage : demo.image;
  return (
    <a
      href={`/${demo.slug}`}
      onTouchStart={() => {
        touched.current = true;
      }}
      onMouseEnter={() => {
        if (!touched.current) setHover(true);
      }}
      onMouseLeave={() => setHover(false)}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 14,
        textDecoration: "none",
        cursor: "pointer",
      }}
    >
      <div
        style={{
          position: "relative",
          aspectRatio: "3 / 4",
          overflow: "hidden",
          background: "var(--bg-raised)",
          borderRadius: "var(--radius-md)",
        }}
      >
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={photo}
            alt={demo.name}
            loading="lazy"
            decoding="async"
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transition: "transform 600ms cubic-bezier(0.4,0,0.2,1), opacity 400ms",
              transform: hover ? "scale(1.04)" : "scale(1)",
            }}
          />
        ) : null}
        <div
          style={{
            position: "absolute",
            top: 12,
            left: 12,
            display: "flex",
            gap: 6,
          }}
        >
          <Tag tone="voltage">Demo</Tag>
        </div>
      </div>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 6,
          flex: 1,
          minWidth: 0,
        }}
      >
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            justifyContent: "space-between",
            alignItems: "baseline",
            gap: 12,
          }}
        >
          <span
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: 13,
              fontWeight: 600,
              color: "var(--fg-heading)",
              letterSpacing: "0.01em",
            }}
          >
            {demo.name}
          </span>
          <span
            style={{
              fontFamily: "var(--font-mono)",
              fontSize: 13,
              color: "var(--fg-heading)",
              fontWeight: 500,
              letterSpacing: "-0.01em",
            }}
          >
            Visit store
          </span>
        </div>
        <Kicker style={{ fontSize: 10 }}>
          {demo.tagline ? `${demo.kind} · ${demo.tagline}` : demo.kind}
        </Kicker>
      </div>
    </a>
  );
}

export function DemoStoreGrid({ demos }: { demos: MarketingDemo[] }) {
  const [kind, setKind] = useState("all");
  const options = useMemo(() => {
    const kinds = Array.from(new Set(demos.map((d) => d.kind))).sort();
    return [
      { value: "all", label: "All", count: demos.length },
      ...kinds.map((k) => ({
        value: k,
        label: k,
        count: demos.filter((d) => d.kind === k).length,
      })),
    ];
  }, [demos]);
  const list = kind === "all" ? demos : demos.filter((d) => d.kind === kind);

  return (
    <section id="demo-stores" style={SECTION_STYLE} aria-labelledby="demo-title">
      <SectionHead
        kicker={`Demo stores · ${demos.length} ${demos.length === 1 ? "store" : "stores"}`}
        title="See what a Kgosi store looks like"
        titleId="demo-title"
        aside={
          options.length > 2 ? (
            <FilterChips options={options} value={kind} onChange={setKind} />
          ) : null
        }
      />
      {demos.length === 0 ? (
        <div style={{ padding: "48px 0", textAlign: "center" }}>
          <Kicker>Demo stores are being set up. Check back soon.</Kicker>
        </div>
      ) : (
        <>
          <p style={{ ...BODY_STYLE, maxWidth: 560, margin: "-12px 0 32px" }}>
            These are demo stores we built to show the range. Tap one and shop around. Nothing you
            buy here is real.
          </p>
          <div className={gridStyles.grid}>
            {list.map((demo, i) => (
              <Reveal key={demo.slug} delay={Math.min(i, 5) * 90}>
                <DemoStoreCard demo={demo} />
              </Reveal>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

export default DemoStoreGrid;
