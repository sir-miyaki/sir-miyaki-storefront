// Home "In motion" band: a short runway loop beside a few lines of copy.
// Stacks on phones (clip on top, capped height), sits side by side from 720px.
// Every prop is optional and defaults to the shop's own band; a store passes
// its own frame (a still photo in the clip's place) and words.
import type { ReactNode } from "react";
import { Kicker } from "@/components/ui";
import { RunwayLoop } from "@/components/ui/RunwayLoop";

/** The clip's frame: 9:16, capped height, rounded, as RunwayLoop is placed here. */
export const RUNWAY_FRAME = { aspectRatio: "9 / 16", maxHeight: "78vh", borderRadius: "var(--radius-md)" } as const;

export interface RunwayBandProps {
  /** What fills the 9:16 frame; the runway clip by default. */
  media?: ReactNode;
  /** The band's accessible name, "In motion" by default. */
  label?: string;
  kicker?: ReactNode;
  title?: ReactNode;
  text?: ReactNode;
  /** The mono small print under the text (the footage credit by default); null for none. */
  note?: ReactNode | null;
}

export function RunwayBand({
  media,
  label = "In motion",
  kicker = "In motion",
  title = "Made to move.",
  text = "See how each piece falls and moves before you choose your size.",
  note = "Demo footage: cottonbro studio, Pexels",
}: RunwayBandProps = {}) {
  return (
    <section id="runway" className="sm-runway" aria-label={label}>
      {media ?? <RunwayLoop style={RUNWAY_FRAME} />}
      <div>
        <Kicker style={{ display: "block", marginBottom: 18 }}>{kicker}</Kicker>
        <h2
          style={{
            fontFamily: "var(--font-display)",
            fontSize: "clamp(34px, 6vw, 64px)",
            color: "var(--fg-heading)",
            lineHeight: 0.95,
            margin: 0,
          }}
        >
          {title}
        </h2>
        {text ? (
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
          {text}
        </p>
        ) : null}
        {note === null ? null : (
        <p
          style={{
            fontFamily: "var(--font-mono)",
            fontSize: 11,
            color: "var(--fg-muted)",
            margin: "28px 0 0",
            letterSpacing: "0.06em",
          }}
        >
          {note}
        </p>
        )}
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
