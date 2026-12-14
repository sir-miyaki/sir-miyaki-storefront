"use client";
import { useEffect } from "react";

/**
 * True when the browser opened this page with a full page load at this very
 * address. False when the page was only drawn by the app's own router on the
 * way somewhere else: after checkout, the router draws the pay page for a
 * moment while the checkout form also loads it in full (serverForm.tsx), and a
 * PayFast hand-over started from that first drawing is cut off by the full
 * load. When the browser can't say how the page was opened, it counts as
 * opened here, as before: on such a browser the old race can still cut the
 * hand-over short, and the page's "Pay with PayFast" button is the way on.
 */
export function openedByFullLoad(win: Window = window): boolean {
  let name: unknown;
  try {
    name = win.performance?.getEntriesByType?.("navigation")?.[0]?.name;
  } catch {
    return true;
  }
  if (typeof name !== "string" || name === "") return true;
  try {
    return new URL(name).pathname === win.location.pathname;
  } catch {
    return true;
  }
}

/** Sends the shopper on to PayFast once, right after the page opens. Coming
 *  back to this page (e.g. with the back button) doesn't send them again, and
 *  a page the router only drew on its way to a full load waits for that load. */
export function AutoSubmit({ formId, onceKey }: { formId: string; onceKey: string }) {
  useEffect(() => {
    if (!openedByFullLoad()) return;
    const key = `kgosi-pay:${onceKey}`;
    try {
      if (window.sessionStorage.getItem(key)) return;
      window.sessionStorage.setItem(key, "1");
    } catch {
      return;
    }
    const form = document.getElementById(formId);
    if (form instanceof HTMLFormElement) form.submit();
  }, [formId, onceKey]);
  return null;
}
