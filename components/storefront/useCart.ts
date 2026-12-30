"use client";
import { startTransition, useCallback, useEffect, useState } from "react";
import { CART_EVENT, cartKey, readCart, writeCart, type CartLine } from "@/lib/shop/cart";

/** The cart for one store, kept in step across tabs and components. */
export function useCart(slug: string): { lines: CartLine[]; ready: boolean; save: (lines: CartLine[]) => void } {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const refresh = () => setLines(readCart(slug));
    // The first read runs as a transition. This hook feeds the store's cart
    // context, which wraps every page; an urgent change to it while a page's
    // own code is still downloading makes React throw away the server-drawn
    // page, show the loading outline and draw the page again, one long task
    // on a phone (speed check, fix/pdp-tbt). A transition waits for the page
    // to hydrate instead. Later reads (a tap, another tab) stay urgent.
    startTransition(() => {
      refresh();
      setReady(true);
    });
    const onCustom = (e: Event) => {
      if ((e as CustomEvent<{ slug?: string }>).detail?.slug === slug) refresh();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === cartKey(slug)) refresh();
    };
    window.addEventListener(CART_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(CART_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, [slug]);

  const save = useCallback((next: CartLine[]) => writeCart(slug, next), [slug]);
  return { lines, ready, save };
}
