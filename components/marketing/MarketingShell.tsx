// Kgosi site chrome for the public pages (home, pricing, about, privacy notice,
// terms, refund policy, sign-in and sign-up). It is the original shop's chrome with Kgosi's words:
// the announcement bar, the header (Kgosi seal only, no word beside it) and
// the footer, around the original app shell (.sm-app in globals.css).
import type { ReactNode } from "react";
import { AnnouncementBar } from "@/components/shell/AnnouncementBar";
import { Header, type HeaderIcons, type HeaderLink } from "@/components/shell/Header";
import { Footer, type FooterColumn, type FooterLink } from "@/components/shell/Footer";
import { KGOSI_LEGAL } from "@/lib/legal";
import { PLANS, TRIAL_DAYS, formatRand } from "@/lib/plans";
import { Speculation } from "./Speculation";

export const CONTACT_EMAIL = "hello@kgosi.shop";

export const ANNOUNCEMENT = `Free ${TRIAL_DAYS}-day trial · ${formatRand(PLANS[0].priceCents)} a month · No cut of your sales`;

export const NAV_LINKS: HeaderLink[] = [
  { label: "How it works", href: "/#how-it-works" },
  { label: "Demo stores", href: "/#demo-stores" },
  { label: "Pricing", href: "/pricing" },
  { label: "About", href: "/about" },
];

/** Kgosi has no search, wishlist or cart of its own: only the account icon. */
const ICONS: HeaderIcons = {
  search: null,
  wishlist: null,
  cart: null,
  account: "/signin",
};

export const FOOTER_COLUMNS: FooterColumn[] = [
  {
    heading: "Kgosi",
    items: [
      { label: "How it works", href: "/#how-it-works" },
      { label: "Demo stores", href: "/#demo-stores" },
      { label: "Pricing", href: "/pricing" },
      { label: "About", href: "/about" },
    ],
  },
  {
    heading: "Your store",
    items: [
      { label: "Start free trial", href: "/signup" },
      { label: "Sign in", href: "/signin" },
      { label: "Refund policy", href: "/refunds" },
    ],
  },
  {
    heading: "Contact",
    items: [{ label: CONTACT_EMAIL, href: `mailto:${CONTACT_EMAIL}` }],
  },
];

/** The original footer's legal links (POPIA · Terms · Privacy), then the refund policy. */
const LEGAL: FooterLink[] = [...KGOSI_LEGAL, { label: "Refund policy", href: "/refunds" }];

export function MarketingShell({ children }: { children: ReactNode }) {
  return (
    <div className="sm-app">
      <AnnouncementBar>{ANNOUNCEMENT}</AnnouncementBar>
      <Header nav={NAV_LINKS} homeHref="/" homeLabel="Kgosi home" icons={ICONS} />
      <main className="sm-app__main">{children}</main>
      <Footer columns={FOOTER_COLUMNS} legal={LEGAL} />
      <Speculation />
    </div>
  );
}

export default MarketingShell;
