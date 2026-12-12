// Sir Miyaki — wishlist state (spec 0020).
//
// CLIENT-SIDE ONLY. There is no backend wishlist endpoint yet (SM_CONFIG.api has
// no wishlist path), so saved pieces are a list of product ids persisted to
// localStorage — exactly as the prototype models wishlist (an array of product
// ids passed into WishlistPage). A future spec can add a real /api/wishlist and
// swap this hook's body without changing the screen.
"use client";

import { useCallback, useEffect, useState } from "react";

const STORAGE_KEY = "sm:wishlist";

function read(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function write(ids: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
  } catch {
    // Storage may be unavailable (private mode / quota) — fail silently.
  }
}

export interface UseWishlist {
  /** Saved product ids. `null` while hydrating (avoids SSR/client mismatch). */
  ids: string[] | null;
  add: (id: string) => void;
  remove: (id: string) => void;
  toggle: (id: string) => void;
  has: (id: string) => boolean;
}

export function useWishlist(): UseWishlist {
  // Start null so the first client render matches the server (empty) markup,
  // then hydrate from localStorage after mount.
  const [ids, setIds] = useState<string[] | null>(null);

  useEffect(() => {
    setIds(read());
  }, []);

  const add = useCallback(
    (id: string) => {
      setIds((prev) => {
        const base = prev ?? [];
        if (base.includes(id)) return base;
        const next = [...base, id];
        write(next);
        return next;
      });
    },
    [],
  );

  const remove = useCallback((id: string) => {
    setIds((prev) => {
      const next = (prev ?? []).filter((x) => x !== id);
      write(next);
      return next;
    });
  }, []);

  const toggle = useCallback((id: string) => {
    setIds((prev) => {
      const base = prev ?? [];
      const next = base.includes(id) ? base.filter((x) => x !== id) : [...base, id];
      write(next);
      return next;
    });
  }, []);

  const has = useCallback((id: string) => (ids ?? []).includes(id), [ids]);

  return { ids, add, remove, toggle, has };
}

export { STORAGE_KEY as WISHLIST_STORAGE_KEY };
