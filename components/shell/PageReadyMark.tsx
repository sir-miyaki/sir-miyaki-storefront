"use client";
import { useEffect } from "react";

/**
 * Marks <html data-page-ready="/the/path"> once the page's own content has
 * hydrated. Pages sit behind a loading boundary (app/dashboard/loading.tsx),
 * which React hydrates on its own, after the root layout: the root mark
 * (HydrationMark) can be set while this part is still plain HTML. An effect
 * here runs only once this boundary has committed, so browser tests wait for
 * it before pressing anything. Renders nothing.
 */
export function PageReadyMark() {
  useEffect(() => {
    const root = document.documentElement;
    const path = window.location.pathname;
    root.dataset.pageReady = path;
    return () => {
      if (root.dataset.pageReady === path) delete root.dataset.pageReady;
    };
  }, []);
  return null;
}
