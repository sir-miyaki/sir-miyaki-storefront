// A Kgosi store's chrome, built from the original shop's own components: the
// AnnouncementBar, the Header (store logo or name in the mark's slot, cart
// opens the original CartDrawer) and the Footer. The demo notice is part of the
// announcement line, so a store page shows one bar under the staging bar.
"use client";

import type { CSSProperties, ReactNode } from "react";
import { AnnouncementBar } from "@/components/shell/AnnouncementBar";
import { Header, type HeaderLink } from "@/components/shell/Header";
import { Footer, type FooterColumn, type FooterLink } from "@/components/shell/Footer";
import headerStyles from "@/components/shell/Header.module.css";
import { CartDrawer } from "@/app/cart/CartDrawer";
import { useCart } from "@/app/cart/CartProvider";

export interface StoreContact {
  email: string | null;
  whatsapp: string | null;
  instagram: string | null;
  facebook: string | null;
}

export interface StoreShellProps {
  slug: string;
  name: string;
  /** A safe logo address, or null to show the store name in the mark's slot. */
  logo: string | null;
  /** The announcement line. */
  announcement: string;
  /** Categories for the header links (without "All"). */
  categories: string[];
  contact: StoreContact;
  /** The owner's colours over the original tokens; empty for the default look. */
  brand?: CSSProperties;
  /** False on a store on hold: no cart in the header and no drawer. */
  showCart?: boolean;
  children: ReactNode;
}

/** At most this many category links sit beside Shop in the header. */
const HEADER_CATEGORIES = 3;

export function storeNav(slug: string, categories: string[]): HeaderLink[] {
  const nav: HeaderLink[] = [{ label: "Shop", href: `/${slug}/shop` }];
  if (categories.length > 1) {
    for (const c of categories.slice(0, HEADER_CATEGORIES)) {
      nav.push({ label: c, href: `/${slug}/shop?category=${encodeURIComponent(c)}` });
    }
  }
  return nav;
}

export function storeFooterColumns(slug: string, contact: StoreContact, showCart = true): FooterColumn[] {
  // A store on hold shows only its break page, so it links to none of its pages.
  const shop: FooterLink[] = showCart
    ? [
        { label: "Shop all", href: `/${slug}/shop` },
        { label: "About", href: `/${slug}#about` },
        { label: "Cart", href: `/${slug}/cart` },
      ]
    : [];
  const reach: FooterLink[] = [];
  if (contact.email) reach.push({ label: contact.email, href: `mailto:${contact.email}` });
  if (contact.whatsapp) reach.push({ label: "WhatsApp", href: `https://wa.me/${contact.whatsapp}` });
  if (contact.instagram) reach.push({ label: "Instagram", href: contact.instagram });
  if (contact.facebook) reach.push({ label: "Facebook", href: contact.facebook });
  const columns: FooterColumn[] = shop.length > 0 ? [{ heading: "Shop", items: shop }] : [];
  if (reach.length > 0) columns.push({ heading: "Contact", items: reach });
  return columns;
}

const STORE_LEGAL: FooterLink[] = [{ label: "Store runs on Kgosi", href: "/" }];

function StoreHeader({ slug, name, logo, categories, showCart }: Omit<StoreShellProps, "announcement" | "contact" | "children">) {
  const { count, openDrawer } = useCart();
  const mark = logo ? (
    // eslint-disable-next-line @next/next/no-img-element -- owner logos live on other hosts
    <img src={logo} alt={name} className={headerStyles.logoSeal} referrerPolicy="no-referrer" />
  ) : (
    name
  );
  return (
    <Header
      nav={showCart ? storeNav(slug, categories) : []}
      homeHref={`/${slug}`}
      homeLabel={`${name} home`}
      mark={mark}
      icons={{ search: null, wishlist: null, account: null, cart: showCart ? `/${slug}/cart` : null }}
      cartCount={count}
      onBag={openDrawer}
    />
  );
}

export function StoreShell(props: StoreShellProps) {
  const { slug, name, announcement, contact, brand, showCart = true, children } = props;
  return (
    <div style={brand && "--bg-page" in brand ? { ...brand, background: "var(--bg-page)" } : brand}>
      <AnnouncementBar>{announcement}</AnnouncementBar>
      <StoreHeader {...props} showCart={showCart} />
      {children}
      <Footer
        name={name}
        columns={storeFooterColumns(slug, contact, showCart)}
        copyright={`© ${new Date().getFullYear()} ${name}`}
        legal={STORE_LEGAL}
      />
      {showCart ? <CartDrawer /> : null}
    </div>
  );
}
