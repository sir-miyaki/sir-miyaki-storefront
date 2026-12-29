"use client";
// Keeps every icon drawn after a shopper moves on from a store page.
//
// The root layout links the icon font in <head>: a store's own pages
// (lib/routes.ts isStorePath) get the smaller copy that holds only
// STORE_ICON_NAMES, every other page the full set. Both are the same Google
// font (same family, axes and settings), so an icon draws the same from either.
// The root layout isn't drawn again when the browser moves between pages
// without a reload, so a page that began on a store and then shows a Kgosi
// page (the privacy notice from the footer, say) adds the full set here. It
// comes later in the page than the small copy, so its @font-face wins, and it
// stays for the rest of the visit. A page that began on the full set never
// renders anything here.
import { usePathname } from "next/navigation";
import { useState } from "react";
import { isStorePath } from "@/lib/routes";

export function IconFontUpgrade({ startedOnStore, fullHref }: { startedOnStore: boolean; fullHref: string }) {
  const onStore = isStorePath(usePathname());
  // Set while rendering (React's pattern for state that follows a change):
  // once a Kgosi page has shown, the full set stays.
  const [needsFull, setNeedsFull] = useState(false);
  if (startedOnStore && !onStore && !needsFull) setNeedsFull(true);
  return needsFull ? <link rel="stylesheet" href={fullHref} /> : null;
}
