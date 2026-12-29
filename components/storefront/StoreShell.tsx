// A Kgosi store's chrome, built from the original shop's own components and
// laid out as the original layout.tsx: the AnnouncementBar, the Header (store
// logo or name in the mark's slot; search, wishlist and a cart that opens the
// original CartDrawer), the page in the original app shell (.sm-app /
// .sm-app__main, so the footer sits at the bottom of a short page) and the
// Footer with the original Shop / Help / Brand columns and Kgosi's legal links.
// The demo notice is part of the announcement line, so a store page shows one
// bar under the staging bar. Shoppers have no accounts, so there is no account
// icon.
"use client";

import type { CSSProperties, MouseEvent, ReactNode } from "react";
import { usePathname } from "next/navigation";
import { AnnouncementBar } from "@/components/shell/AnnouncementBar";
import { Header, type HeaderLink } from "@/components/shell/Header";
import { Footer, type FooterColumn, type FooterLink } from "@/components/shell/Footer";
import headerStyles from "@/components/shell/Header.module.css";
import { CartDrawer } from "@/app/cart/CartDrawer";
import { useCart } from "@/app/cart/CartProvider";
import { KGOSI_LEGAL } from "@/lib/legal";
import { SEARCH_HASH, SEARCH_INPUT_ID } from "@/lib/shop/browse";
import { useStoreWishlist } from "./useStoreWishlist";
import { CategoryBar, type CategoryBarProps } from "./CategoryBar";
import { GroceryDrawer, type GroceryDrawerProps } from "./GroceryDrawer";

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
  /** True when the store's home page has an about band to link to. */
  hasAbout?: boolean;
  /** Ids of the store's active products: the wishlist counts only these. */
  productIds?: string[];
  /**
   * The aisle or category bar right under the header (grid spec). Left out on a
   * store on hold, which shows no shop header links.
   */
  categoryBar?: Omit<CategoryBarProps, "current">;
  /** A Grocery store's bag drawer (GR-drawer) in place of the original one. */
  groceryBag?: GroceryDrawerProps;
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

export interface StoreFooterOptions {
  /** False on a store on hold, which links to none of its pages. */
  open?: boolean;
  /** True when the home page has an about band. */
  hasAbout?: boolean;
}

/**
 * The original footer's Shop / Help / Brand columns, with only links that work
 * for this store: its shop, wishlist and cart; its contact email and the
 * Shipping & returns page (which needs that email); its about band and social
 * pages. A column with nothing in it is left out.
 */
export function storeFooterColumns(slug: string, contact: StoreContact, { open = true, hasAbout = false }: StoreFooterOptions = {}): FooterColumn[] {
  const shop: FooterLink[] = open
    ? [
        { label: "Shop all", href: `/${slug}/shop` },
        { label: "Wishlist", href: `/${slug}/wishlist` },
        { label: "Cart", href: `/${slug}/cart` },
      ]
    : [];
  const help: FooterLink[] = [];
  if (open && contact.email) help.push({ label: "Shipping & returns", href: `/${slug}/shipping` });
  if (contact.email) help.push({ label: "Contact", href: `mailto:${contact.email}` });
  if (contact.whatsapp) help.push({ label: "WhatsApp", href: `https://wa.me/${contact.whatsapp}` });
  const brand: FooterLink[] = [];
  if (open && hasAbout) brand.push({ label: "About", href: `/${slug}#about` });
  if (contact.instagram) brand.push({ label: "Instagram", href: contact.instagram });
  if (contact.facebook) brand.push({ label: "Facebook", href: contact.facebook });
  return [
    { heading: "Shop", items: shop },
    { heading: "Help", items: help },
    { heading: "Brand", items: brand },
  ].filter((c) => c.items.length > 0);
}

/** The header's search icon: the store's own shop page with its search box. */
export function storeSearchHref(slug: string): string {
  return `/${slug}/shop${SEARCH_HASH}`;
}

function StoreHeader({ slug, name, logo, categories, showCart, productIds }: Omit<StoreShellProps, "announcement" | "contact" | "children">) {
  const { count, openDrawer } = useCart();
  const wishlist = useStoreWishlist(slug, showCart ? productIds : undefined);
  const pathname = usePathname();
  const shopPath = `/${slug}/shop`;
  // Already on the shop page: put the cursor in its search box, keeping the
  // filters in the address. Anywhere else the link takes the shopper there.
  const onSearch = (e: MouseEvent<HTMLAnchorElement>) => {
    if (pathname !== shopPath) return;
    const box = document.getElementById(SEARCH_INPUT_ID);
    if (!box) return;
    e.preventDefault();
    box.focus();
  };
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
      icons={{
        search: showCart ? storeSearchHref(slug) : null,
        wishlist: showCart ? `/${slug}/wishlist` : null,
        account: null,
        cart: showCart ? `/${slug}/cart` : null,
      }}
      cartCount={count}
      wishCount={showCart ? wishlist.ids.length : 0}
      onBag={openDrawer}
      onSearch={onSearch}
    />
  );
}

export function StoreShell(props: StoreShellProps) {
  const { slug, name, announcement, contact, brand, showCart = true, hasAbout = false, categoryBar, groceryBag, children } = props;
  const pathname = usePathname();
  return (
    <div
      className="sm-app"
      style={brand && "--bg-page" in brand ? { ...brand, background: "var(--bg-page)" } : brand}
    >
      <AnnouncementBar>{announcement}</AnnouncementBar>
      <StoreHeader {...props} showCart={showCart} />
      {categoryBar && showCart ? <CategoryBar {...categoryBar} current={pathname} /> : null}
      {/* The page brings its own <main>, so the shell's grows as a plain box. */}
      <div className="sm-app__main">{children}</div>
      <Footer
        name={name}
        columns={storeFooterColumns(slug, contact, { open: showCart, hasAbout })}
        copyright={`© ${new Date().getFullYear()} ${name}`}
        legal={KGOSI_LEGAL}
      />
      {showCart ? groceryBag ? <GroceryDrawer {...groceryBag} /> : <CartDrawer /> : null}
    </div>
  );
}
