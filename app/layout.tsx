import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { fontVariables, MATERIAL_SYMBOLS_HREF } from "./fonts";
import { AnnouncementBar } from "@/components/shell/AnnouncementBar";
import { HeaderConnected } from "@/components/shell/HeaderConnected";
import { Footer } from "@/components/shell/Footer";
import { CartProvider } from "@/app/cart/CartProvider";
import { CartDrawer } from "@/app/cart/CartDrawer";
import { CookieBanner } from "@/app/_components/CookieBanner";
// Side-effect import (server-only): registers the DB readers on globalThis so the
// isomorphic SM_API seam renders server components straight from Postgres (0023).
import "@/lib/server-data";
import { getBrand } from "@/lib/brand";
import { searchRobots } from "@/lib/env";
import { StagingBanner } from "@/components/shell/StagingBanner";

export function generateMetadata(): Metadata {
  const brand = getBrand();
  const meta: Metadata = brand.id === "kgosi"
    ? {
        title: "Kgosi",
        description: "Kgosi — limited, numbered pieces, cut and finished in Johannesburg.",
      }
    : {
        title: "Sir Miyaki",
        description:
          "Sir Miyaki — numbered, limited streetwear drops from Johannesburg.",
      };
  // The staging site asks search engines not to index or follow it.
  const robots = searchRobots();
  return robots ? { ...meta, robots } : meta;
}

// Every screen reads live stock, prices and drop status from Postgres, so render
// per request. Without this, `next build` prerenders pages like `/` at build time
// (needing a database inside the image build) and then serves stale catalogue
// data until the next deploy.
export const dynamic = "force-dynamic";

export default function RootLayout({ children }: { children: ReactNode }) {
  const brand = getBrand();
  return (
    <html lang="en" data-theme="miyaki" data-brand={brand.id} className={fontVariables}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href={MATERIAL_SYMBOLS_HREF} />
      </head>
      <body>
        {/* Global cart context: the header bag badge + the slide-over drawer are
            available on every route (spec 0023 shell wiring). */}
        <CartProvider>
          <div className="sm-app">
            {/* Shows only on the staging site (APP_ENV=staging). */}
            <StagingBanner />
            <AnnouncementBar />
            <HeaderConnected />
            <main className="sm-app__main">{children}</main>
            <Footer />
          </div>
          <CartDrawer />
        </CartProvider>
        {/* POPIA cookie consent (Essential on; Analytics/Marketing opt-in). */}
        <CookieBanner />
      </body>
    </html>
  );
}
