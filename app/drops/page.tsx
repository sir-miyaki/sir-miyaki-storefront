// Sir Miyaki — Drops calendar, route /drops (spec 0018).
// Verbatim port of DropsPage from designs/components/drops.jsx: a masthead
// ("Release calendar" / "The Drops") + chronological chapter rows, each alternating
// 1fr | 1fr (DropRow handles flip + status treatment). Data binds to
// SM_API.getDrops() (the seam — mock now, real fetch in 0023).
//
// Responsive (README §Drops): rows are a 1fr | 1fr grid on desktop (>720px),
// stacking to image-over-copy on phone/tablet. Page padding 28px → 16px on mobile.

import type { Metadata } from "next";
import { SM_API } from "@/lib/sm-api";
import { Kicker } from "@/components/ui";
import { DropRow } from "./DropRow";
import { brandTitle, getBrand } from "@/lib/brand";

export const metadata: Metadata = {
  title: brandTitle("The Drops"),
  description:
    `The ${getBrand().name} release calendar. Each chapter is cut once and numbered. When a drop sells through, it's archived — never restocked.`,
};

export default async function DropsPage() {
  const drops = await SM_API.getDrops();

  return (
    <main>
      {/* Masthead */}
      <section className="sm-drops-masthead">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            flexWrap: "wrap",
            gap: 20,
          }}
        >
          <div>
            <Kicker style={{ display: "block", marginBottom: 14 }}>Release calendar</Kicker>
            <h1
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(40px, 6vw, 72px)",
                color: "var(--fg-heading)",
                margin: 0,
                lineHeight: 0.95,
              }}
            >
              The Drops
            </h1>
          </div>
          <p
            style={{
              fontFamily: "var(--font-sans)",
              fontSize: 14,
              color: "var(--fg-body)",
              maxWidth: 340,
              lineHeight: 1.6,
              margin: 0,
            }}
          >
            Each chapter is cut once and numbered. When a drop sells through, it&apos;s archived —
            never restocked. Join the list for first access.
          </p>
        </div>
      </section>

      {/* Chapter rows */}
      <section className="sm-drops-rows">
        {drops.map((drop, i) => (
          <DropRow key={drop.id} drop={drop} flip={i % 2 === 1} />
        ))}
      </section>

      {/* Mobile-first responsive layer — base ~360px stacks; split at 720px. */}
      <style>{`
        .sm-drops-masthead {
          padding: 48px 16px 32px;
          border-bottom: 1px solid var(--border-default);
        }
        .sm-drops-rows {
          padding: 12px 16px 72px;
        }
        .sm-drop-row {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 24px;
          align-items: stretch;
          padding: 36px 0;
          border-bottom: 1px solid var(--border-default);
        }
        /* Mobile: image-over-copy regardless of desktop flip order. */
        .sm-drop-row .sm-drop-media { order: 0; }
        .sm-drop-row .sm-drop-body { order: 1; }
        @media (min-width: 720px) {
          .sm-drops-masthead { padding: 48px 28px 32px; }
          .sm-drops-rows { padding: 12px 28px 72px; }
          .sm-drop-row {
            grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
            gap: 44px;
            padding: 44px 0;
          }
          /* Reset order so the JSX flip controls desktop column placement. */
          .sm-drop-row .sm-drop-media,
          .sm-drop-row .sm-drop-body { order: 0; }
        }
      `}</style>
    </main>
  );
}
