// Home "In motion" band: a short runway loop beside a few lines of copy.
// Stacks on phones (clip on top, capped height), sits side by side from 720px.
import { Kicker } from "@/components/ui";
import { RunwayLoop } from "@/components/ui/RunwayLoop";

export function RunwayBand() {
  return (
    <section id="runway" className="sm-runway" aria-label="In motion">
      <RunwayLoop style={{ aspectRatio: "9 / 16", maxHeight: "78vh", borderRadius: "var(--radius-md)" }} />
      <div>
        <Kicker style={{ display: "block", marginBottom: 18 }}>In motion</Kicker>
        <h2
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "clamp(34px, 6vw, 64px)",
            color: "var(--fg-heading)",
            lineHeight: 0.95,
            margin: 0,
          }}
        >
          Made to move.
        </h2>
        <p
          style={{
            fontFamily: "var(--font-sans)",
            fontSize: 15,
            color: "var(--fg-body)",
            margin: "20px 0 0",
            maxWidth: 420,
            lineHeight: 1.6,
          }}
        >
          See how each piece falls and moves before you choose your size.
        </p>
        <p
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            color: "var(--fg-muted)",
            margin: "28px 0 0",
            letterSpacing: "0.06em",
          }}
        >
          Demo footage: cottonbro studio, Pexels
        </p>
      </div>
      <style>{`
        .sm-runway {
          display: grid;
          gap: 32px;
          padding: 72px var(--gutter);
          align-items: center;
          max-width: 1200px;
          margin: 0 auto;
        }
        .sm-runway > :first-child { width: 100%; max-width: 420px; justify-self: center; }
        @media (min-width: 720px) {
          .sm-runway { grid-template-columns: minmax(0, 420px) minmax(0, 1fr); gap: 64px; }
        }
      `}</style>
    </section>
  );
}

export default RunwayBand;
