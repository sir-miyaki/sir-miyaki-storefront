"use client";
// Plays a piece of motion the first time it scrolls into view. Until the
// script runs, and always for people who asked their device for less motion,
// the piece shows its last frame: nothing is ever hidden behind an animation.
import { useEffect, useRef, useState } from "react";
import { prefersReducedMotion } from "@/components/motion/Reveal";

export type PlayState = "still" | "waiting" | "playing";

export function usePlayOnView<T extends HTMLElement>(): [React.RefObject<T | null>, PlayState] {
  const ref = useRef<T | null>(null);
  const [state, setState] = useState<PlayState>("still");

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || typeof IntersectionObserver === "undefined") return;
    setState("waiting");
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setState("playing");
          io.disconnect();
        }
      },
      { threshold: 0.35 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return [ref, state];
}
