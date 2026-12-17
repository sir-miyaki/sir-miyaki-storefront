// Motion that sits on top of the original look. The resting state (after the
// reveal, or straight away with reduced motion or no JavaScript) is exactly the
// original design: motion never changes where things end up, only how they arrive.
"use client";

import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ElementType,
  type ReactNode,
} from "react";
import styles from "./motion.module.css";

export interface RevealProps {
  children: ReactNode;
  /** Delay in ms, for staggering items in a row. */
  delay?: number;
  as?: ElementType;
  className?: string;
  style?: CSSProperties;
}

/** True when the visitor asked their device for less motion. */
export function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-reduced-motion: reduce)").matches
    : true;
}

/**
 * Fades and lifts its children in the first time they scroll into view.
 * Server-rendered as visible, so nothing waits on JavaScript; only after
 * hydration, and only for content still below the fold, is it hidden and
 * then revealed.
 */
export function Reveal({ children, delay = 0, as: Tag = "div", className, style }: RevealProps) {
  const ref = useRef<HTMLElement | null>(null);
  const [state, setState] = useState<"static" | "waiting" | "shown">("static");

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || typeof IntersectionObserver === "undefined") return;
    // Already on screen at load: leave it alone so the first paint never flickers.
    const box = el.getBoundingClientRect();
    if (box.top < window.innerHeight) return;
    setState("waiting");
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setState("shown");
          io.disconnect();
        }
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const cls = [
    styles.reveal,
    state === "waiting" ? styles.waiting : "",
    state === "shown" ? styles.shown : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <Tag
      ref={ref}
      className={cls}
      data-reveal={state}
      style={delay ? { ...style, transitionDelay: `${delay}ms` } : style}
    >
      {children}
    </Tag>
  );
}

export default Reveal;
