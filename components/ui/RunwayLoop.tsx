// Short, silent, looping runway clip (stands in for a GIF, at a fraction of the
// data). It only starts loading once it scrolls near the screen, pauses when it
// leaves, and never plays for visitors who ask for less motion or less data:
// they see the still poster instead. A small button lets anyone pause it.
"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";

export interface RunwayClip {
  /** MP4 files, smallest first. The next one is tried if a file fails. */
  sources: string[];
  /** Still frame shown before playback, and instead of it for reduced motion. */
  poster: string;
  /** Describes the clip for screen readers. */
  label: string;
}

/** Free stock clip: "Fashion Model Walking in the Runway" by cottonbro studio
 *  on Pexels (Pexels License). Source listed in CHANGELOG.md. */
export const RUNWAY_CLIP: RunwayClip = {
  sources: [
    "https://www.pexels.com/download/video/9512048/?fps=25.0&h=960&w=506",
    "https://videos.pexels.com/video-files/9512048/9512048-uhd_1440_2732_25fps.mp4",
  ],
  poster:
    "https://images.pexels.com/videos/9512048/pexels-photo-9512048.jpeg?auto=compress&cs=tinysrgb&w=600",
  label: "A model walking a runway",
};

/** True when the clip should stay a still image: reduced motion, data saver,
 *  or no way to tell (no matchMedia, e.g. during server render). */
export function prefersStill(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return true;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return true;
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(conn?.saveData);
}

export interface RunwayLoopProps {
  clip?: RunwayClip;
  style?: CSSProperties;
}

export function RunwayLoop({ clip = RUNWAY_CLIP, style }: RunwayLoopProps) {
  const ref = useRef<HTMLVideoElement>(null);
  const [still, setStill] = useState(true);
  const [near, setNear] = useState(false);
  const [paused, setPaused] = useState(false);
  const [sourceIndex, setSourceIndex] = useState(0);

  useEffect(() => {
    if (prefersStill()) return;
    setStill(false);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (still || !el) return;
    el.muted = true;
    if (typeof IntersectionObserver === "undefined") {
      setNear(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setNear(true);
            if (!paused) void el.play?.()?.catch(() => undefined);
          } else {
            el.pause?.();
          }
        }
      },
      { rootMargin: "200px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [still, paused]);

  const frame: CSSProperties = {
    position: "relative",
    overflow: "hidden",
    background: "var(--bg-raised)",
    ...style,
  };
  const media: CSSProperties = { display: "block", width: "100%", height: "100%", objectFit: "cover" };

  if (still) {
    return (
      <div style={frame}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={clip.poster} alt={clip.label} style={media} />
      </div>
    );
  }

  const src = near ? clip.sources[sourceIndex] : undefined;
  const toggle = () => {
    const el = ref.current;
    if (!el) return;
    if (paused) {
      setPaused(false);
      void el.play?.()?.catch(() => undefined);
    } else {
      setPaused(true);
      el.pause?.();
    }
  };

  return (
    <div style={frame}>
      <video
        ref={ref}
        src={src}
        poster={clip.poster}
        aria-label={clip.label}
        muted
        loop
        playsInline
        autoPlay={near && !paused}
        preload="none"
        onError={() => {
          if (sourceIndex < clip.sources.length - 1) setSourceIndex(sourceIndex + 1);
          else setStill(true);
        }}
        style={media}
      />
      <button
        type="button"
        onClick={toggle}
        aria-label={paused ? "Play video" : "Pause video"}
        style={{
          position: "absolute",
          right: 12,
          bottom: 12,
          minWidth: 44,
          minHeight: 44,
          border: "1px solid var(--border-default)",
          borderRadius: "var(--radius-sm)",
          background: "color-mix(in srgb, var(--bg-surface) 75%, transparent)",
          color: "var(--fg-heading)",
          cursor: "pointer",
          fontFamily: "var(--font-mono)",
          fontSize: 11,
          letterSpacing: "0.08em",
          textTransform: "uppercase",
        }}
      >
        {paused ? "Play" : "Pause"}
      </button>
    </div>
  );
}

export default RunwayLoop;
