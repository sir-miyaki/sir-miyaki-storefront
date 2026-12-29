"use client";
// Saves or unsaves one product on this store's wishlist (GR-product-saved).
import { useCallback } from "react";
import { readWishlist, writeWishlist } from "@/lib/shop/wishlist";
import { useStoreWishlist } from "./useStoreWishlist";

export function useWishlistToggle(slug: string, id: string): { saved: boolean; toggle: () => void } {
  const { ids } = useStoreWishlist(slug);
  const saved = ids.includes(id);
  const toggle = useCallback(() => {
    const now = readWishlist(slug);
    writeWishlist(slug, now.includes(id) ? now.filter((x) => x !== id) : [...now, id]);
  }, [slug, id]);
  return { saved, toggle };
}
