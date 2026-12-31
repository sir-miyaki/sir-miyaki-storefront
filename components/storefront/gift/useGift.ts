// The shopper's gift choice in this browser (lib/shop/gift.ts), kept in step
// across tabs and pages like the bag.
"use client";
import { useEffect, useState } from "react";
import { GIFT_EVENT, NO_GIFT, giftKey, readGift, type GiftChoice } from "@/lib/shop/gift";

export function useGift(slug: string): [GiftChoice, boolean] {
  const [choice, setChoice] = useState<GiftChoice>(NO_GIFT);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const refresh = () => setChoice(readGift(slug));
    refresh();
    setReady(true);
    const onCustom = (e: Event) => {
      if ((e as CustomEvent<{ slug?: string }>).detail?.slug === slug) refresh();
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === giftKey(slug)) refresh();
    };
    window.addEventListener(GIFT_EVENT, onCustom);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(GIFT_EVENT, onCustom);
      window.removeEventListener("storage", onStorage);
    };
  }, [slug]);
  return [choice, ready];
}
