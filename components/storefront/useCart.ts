"use client";
import { useCallback, useEffect, useState } from "react";
import { CART_EVENT, cartKey, readCart, writeCart, type CartLine } from "@/lib/shop/cart";

/** The cart for one store, kept in step across tabs and components. */
export function useCart(slug: string): { lines: CartLine[]; ready: boolean; save: (lines: CartLine[]) => void } {
  const [lines, setLines] = useState<CartLine[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const refresh = () => setLines(readCart(slug));
    refresh();
    setReady(true);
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
