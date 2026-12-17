// Fades a photo in once it has loaded. Opacity only: the loaded photo looks
// exactly as before. The server renders the photo visible, so nothing waits on
// JavaScript; only a photo still loading after hydration is hidden, then shown
// when it arrives. Off when the visitor asks their device for less motion.
"use client";

import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import { prefersReducedMotion } from "@/components/motion";

export interface ImageFade {
  ref: RefObject<HTMLImageElement | null>;
  /** Spread into the img's style; empty once the photo is shown. */
  style: CSSProperties;
  onLoad: () => void;
}

export function useImageFade(): ImageFade {
  const ref = useRef<HTMLImageElement | null>(null);
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    const img = ref.current;
    if (!img || img.complete || prefersReducedMotion()) return;
    setWaiting(true);
  }, []);

  return {
    ref,
    style: waiting ? { opacity: 0 } : {},
    onLoad: () => setWaiting(false),
  };
}
