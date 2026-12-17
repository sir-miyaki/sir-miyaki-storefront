"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { WISHLIST_EVENT, pruneWishlist, readWishlist, removeFromWishlist, wishlistKey } from "@/lib/shop/wishlist";

export interface StoreWishlist {
  /** Saved product ids, oldest first. Empty until read from the browser. */
  ids: string[];
  /** False until the saved list has been read (avoids a server/client mismatch). */
  ready: boolean;
  remove: (id: string) => void;
}

/**
 * The wishlist for one store, kept in step across tabs and components.
 * With `known` (the ids of the products the store lists now), saved ids of
 * products that are gone or hidden are dropped from the browser's list.
 */
export function useStoreWishlist(slug: string, known?: readonly string[]): StoreWishlist {
  const [ids, setIds] = useState<string[]>([]);
  const [ready, setReady] = useState(false);
  const knownKey = known ? known.join(",") : null;
  const knownSet = useMemo(() => (knownKey === null ? null : new Set(knownKey ? knownKey.split(",") : [])), [knownKey]);

  useEffect(() => {
    const refresh = () => setIds(knownSet ? pruneWishlist(slug, knownSet) : readWishlist(slug));
    refresh();
    setReady(true);
    const onCustom = (e: Event) => {
      if ((e as CustomEvent<{ slug?: string }>).detail?.slug === slug) refresh();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === wishlistKey(slug)) refresh();
    };
    window.addEventListener(WISHLIST_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(WISHLIST_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, [slug, knownSet]);

  const remove = useCallback((id: string) => removeFromWishlist(slug, id), [slug]);
  return { ids, ready, remove };
}
