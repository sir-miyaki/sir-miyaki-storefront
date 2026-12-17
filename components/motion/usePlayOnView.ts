// Plays a one-shot animation the first time its element scrolls into view.
//
//   "static"  the server render, no JavaScript yet, reduced motion, or the
//             element was already on screen at load: the final frame shows.
//   "idle"    hydrated and still below the fold: the first frame waits.
//   "play"    in view: the animation runs.
//   "done"    the animation finished: the final frame stays.
//
// The final frame is always the resting design, so a visitor who never sees
// the motion sees exactly the same page.
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "./Reveal";

export type PlayState = "static" | "idle" | "play" | "done";

export function usePlayOnView<T extends HTMLElement>(durationMs: number) {
  const ref = useRef<T | null>(null);
  const [state, setState] = useState<PlayState>("static");
  const [reduced, setReduced] = useState(true);

  useEffect(() => {
    const isReduced = prefersReducedMotion();
    setReduced(isReduced);
    const el = ref.current;
    if (!el || isReduced || typeof IntersectionObserver === "undefined") return;
    if (el.getBoundingClientRect().top < window.innerHeight) return;
    setState("idle");
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setState("play");
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -15% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (state !== "play") return;
    const t = window.setTimeout(() => setState("done"), durationMs);
    return () => window.clearTimeout(t);
  }, [state, durationMs]);

  /** Plays it again from the start (the "Play again" button). */
  const replay = useCallback(() => {
    if (reduced) return;
    setState("idle");
    // Two frames: one to paint the first frame, one to start the run.
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => setState("play")));
  }, [reduced]);

  return { ref, state, reduced, replay };
}
