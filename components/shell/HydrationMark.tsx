"use client";
import { useEffect } from "react";

/**
 * Marks <html data-hydrated="1"> once React has taken over the page. Browser
 * tests wait for it before typing or clicking, so a form is never sent while
 * the page is still loading its scripts. Renders nothing.
 */
export function HydrationMark() {
  useEffect(() => {
    document.documentElement.dataset.hydrated = "1";
  }, []);
  return null;
}
