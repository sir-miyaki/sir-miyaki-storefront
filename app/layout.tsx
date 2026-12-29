import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { fontVariables, MATERIAL_SYMBOLS_HREF, STORE_SYMBOLS_HREF } from "./fonts";
// Side-effect import (server-only): registers the DB readers on globalThis so the
// isomorphic SM_API seam still renders the archived single-store screens.
import "@/lib/server-data";
import { searchRobots } from "@/lib/env";
import { StagingBanner } from "@/components/shell/StagingBanner";
import { HydrationMark } from "@/components/shell/HydrationMark";
import { IconFontUpgrade } from "@/components/shell/IconFont";
import { headers } from "next/headers";
import { isStorePath } from "@/lib/routes";
import { CookieBanner } from "@/app/_components/CookieBanner";
import { CONSENT_PRECHECK } from "@/lib/cookie-consent";

export function generateMetadata(): Metadata {
  const meta: Metadata = {
    title: "Kgosi",
    description: "Kgosi gives small South African brands a store of their own, for one monthly price and no cut of their sales.",
  };
  // The staging site asks search engines not to index or follow it.
  const robots = searchRobots();
  return robots ? { ...meta, robots } : meta;
}

// Pages read live data (stores, products, sessions) per request.
export const dynamic = "force-dynamic";

// One root for the whole platform. Each area brings its own chrome: the Kgosi
// site (components/marketing), the Kgosi CRM and owner dashboard
// (components/platform), and each store's storefront (components/storefront).
// The original shop's POPIA cookie banner is mounted here, as it was in the
// original shop, so every page asks once for cookie consent.
export default async function RootLayout({ children }: { children: ReactNode }) {
  // A store's own pages load the smaller icon font (STORE_ICON_NAMES); every
  // other page keeps the full set. Middleware sets x-kgosi-path on every page.
  const kgosiPath = (await headers()).get("x-kgosi-path");
  // TEMPORARY speed bisect: the product page keeps the full font for one CI run.
  const onStore = isStorePath(kgosiPath) && !(kgosiPath ?? "").includes("/p/");
  return (
    // The consent check below may add data-cookie-choice to <html> before React
    // takes over, so <html> alone is let off the hydration comparison.
    <html lang="en" data-theme="base" data-brand="kgosi" className={fontVariables} suppressHydrationWarning>
      <head>
        {/* Hides the cookie banner before the first paint once a choice is stored (lib/cookie-consent.ts). */}
        <script dangerouslySetInnerHTML={{ __html: CONSENT_PRECHECK }} />
        {/* The hero and product photos come from here; connecting early saves a round trip on phones. */}
        <link rel="preconnect" href="https://images.unsplash.com" />
        {/* The icon font, served from this site (see app/fonts.ts): store pages get the smaller copy. */}
        <link rel="stylesheet" href={onStore ? STORE_SYMBOLS_HREF : MATERIAL_SYMBOLS_HREF} />
      </head>
      <body className="kgosi-body">
        {/* Shows only on the staging site (APP_ENV=staging). */}
        <StagingBanner />
        {children}
        {/* Adds the full icon set if this visit moves on from a store page to a Kgosi page. */}
        <IconFontUpgrade startedOnStore={onStore} fullHref={MATERIAL_SYMBOLS_HREF} />
        {/* POPIA cookie consent, as in the original shop. */}
        <CookieBanner />
        {/* Tells browser tests the page is ready for input. */}
        <HydrationMark />
      </body>
    </html>
  );
}
