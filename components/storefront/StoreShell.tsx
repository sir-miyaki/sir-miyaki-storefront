// A Kgosi store's chrome, built from the original shop's own components and
// laid out as the original layout.tsx: the AnnouncementBar, the Header (store
// logo or name in the mark's slot; search, wishlist and a cart that opens the
// original CartDrawer), the page in the original app shell (.sm-app /
// .sm-app__main, so the footer sits at the bottom of a short page) and the
// Footer with the original Shop / Help / Brand columns and Kgosi's legal links.
// The demo notice is part of the announcement line, so a store page shows one
// bar under the staging bar. A Grocery store's shoppers have accounts (step 7),
// so its header has the account icon; other stores' shoppers have none yet.
"use client";

import { useCallback, useEffect, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import dynamic from "next/dynamic";
import { AnnouncementBar } from "@/components/shell/AnnouncementBar";
import { Header, type HeaderLink } from "@/components/shell/Header";
import { Footer, type FooterColumn, type FooterLink } from "@/components/shell/Footer";
import headerStyles from "@/components/shell/Header.module.css";
import { CartDrawer } from "@/app/cart/CartDrawer";
import { useCart } from "@/app/cart/CartProvider";
import { KGOSI_LEGAL } from "@/lib/legal";
import { SEARCH_HASH, SEARCH_INPUT_ID } from "@/lib/shop/browse";
import { GROCERY_SHOWN, type GroceryShown } from "@/lib/shop/grocery-shown";
import { accountPath } from "@/lib/shop/shopper-paths";
import { HELP_WORDS, KGOSI_SITE_HREF, helpPaths } from "@/lib/shop/store-help-words";
import { useStoreWishlist } from "./useStoreWishlist";
import { CategoryBar, type CategoryBarProps } from "./CategoryBar";
import type { GroceryDrawerProps } from "./GroceryDrawer";
import type { SearchItem } from "./GrocerySearch";

// Only a Grocery store draws these two, so other stores never download their
// code or styles: each loads as its own chunk when a Grocery store renders it.
const GroceryDrawer = dynamic(() => import("./GroceryDrawer").then((m) => m.GroceryDrawer));
const GrocerySearch = dynamic(() => import("./GrocerySearch").then((m) => m.GrocerySearch));
// GR-cookies, a Grocery store's cookie box (step 15).
const CookieBanner = dynamic(() => import("./help/CookieBanner").then((m) => m.CookieBanner));

/** What a Grocery store's chrome adds (step 6, GA-*): its search panel. */
export interface GroceryChrome {
  searchItems: SearchItem[];
  popularSearches: string[];
}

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
  /** Set on a Grocery store: "Aisles" in the menu, its footer links and the
   *  search panel (GA-home, GA-search). */
  grocery?: GroceryChrome;
  /** Set on a Categories store on the Grocery template (step 16, HD-home):
   *  its menu and footer, the Grocery legal row and cookie box, and the
   *  account icon. */
  shelf?: ShelfChrome;
  /** The footer's town after the name (step 16, GF-home's "· Pretoria"); "" for none. */
  town?: string;
  children: ReactNode;
}

/** A Categories store's menu and footer links (HD-home): Categories, its
 *  first category, and its own page ("Sets"). */
export interface ShelfChrome {
  first: HeaderLink | null;
  special: { menu: string; footer: string; href: string } | null;
}

/** At most this many category links sit beside Shop in the header. */
const HEADER_CATEGORIES = 3;

export function storeNav(slug: string, categories: string[], grocery = false, shown: GroceryShown = GROCERY_SHOWN, shelf?: ShelfChrome): HeaderLink[] {
  // A Categories store's menu as HD-home draws it: Categories, its first
  // category, and its own page.
  if (shelf) {
    const nav: HeaderLink[] = [{ label: "Categories", href: `/${slug}/categories` }];
    if (shelf.first) nav.push(shelf.first);
    if (shelf.special) nav.push({ label: shelf.special.menu, href: shelf.special.href });
    return nav;
  }
  // A Grocery store's menu as GA-home draws it: Aisles, Recipes, Buy again.
  if (grocery) {
    const nav: HeaderLink[] = [{ label: "Aisles", href: `/${slug}/aisles` }];
    if (shown.menuRecipes) nav.push({ label: "Recipes", href: `/${slug}/recipes` });
    if (shown.menuBuyAgain) nav.push({ label: "Buy again", href: `/${slug}/buy-again` });
    return nav;
  }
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
  /** A Grocery store: the columns every GA drawing draws (Shop: All aisles,
   *  Recipes, Buy again, Wishlist; Help: Contact, FAQ; Brand: About, Account). */
  grocery?: boolean;
  /** Which not-yet-built Grocery links show (tests switch them on). */
  shown?: GroceryShown;
  /** A Categories store (step 16). */
  shelf?: ShelfChrome;
}

/**
 * The original footer's Shop / Help / Brand columns, with only links that work
 * for this store: its shop, wishlist and cart; its contact email and the
 * Shipping & returns page (which needs that email); its about band and social
 * pages. A column with nothing in it is left out.
 */
export function groceryFooterColumns(slug: string, contact: StoreContact, open: boolean, hasAbout: boolean, shown: GroceryShown): FooterColumn[] {
  const shop: FooterLink[] = [];
  const help: FooterLink[] = [];
  const brand: FooterLink[] = [];
  if (open) {
    shop.push({ label: "All aisles", href: `/${slug}/aisles` });
    if (shown.footerRecipes) shop.push({ label: "Recipes", href: `/${slug}/recipes` });
    if (shown.footerBuyAgain) shop.push({ label: "Buy again", href: `/${slug}/buy-again` });
    shop.push({ label: "Wishlist", href: `/${slug}/wishlist` });
  }
  // GA-home and every GR drawing: Delivery & returns, Contact, FAQ (step 15).
  if (open) {
    help.push({ label: "Delivery & returns", href: helpPaths(slug).shipping });
    help.push({ label: "Contact", href: helpPaths(slug).contact });
  } else if (contact.email) help.push({ label: "Contact", href: `mailto:${contact.email}` });
  if (open && shown.footerFaq) help.push({ label: "FAQ", href: helpPaths(slug).faq });
  if (open && hasAbout) brand.push({ label: "About", href: `/${slug}#about` });
  if (open && shown.footerAccount) brand.push({ label: "Account", href: accountPath(slug) });
  return [
    { heading: "Shop", items: shop },
    { heading: "Help", items: help },
    { heading: "Brand", items: brand },
  ].filter((c) => c.items.length > 0);
}

/** A Categories store's columns as HD-home draws them (Shop: All categories,
 *  its own page, Your bag, Wishlist; Help: Delivery & returns, Contact, FAQ;
 *  Brand: About, Account). */
export function shelfFooterColumns(slug: string, contact: StoreContact, open: boolean, hasAbout: boolean, shelf: ShelfChrome): FooterColumn[] {
  const columns = groceryFooterColumns(slug, contact, open, hasAbout, GROCERY_SHOWN);
  if (!open) return columns;
  const shop: FooterLink[] = [{ label: "All categories", href: `/${slug}/categories` }];
  if (shelf.special) shop.push({ label: shelf.special.footer, href: shelf.special.href });
  shop.push({ label: "Your bag", href: `/${slug}/cart` }, { label: "Wishlist", href: `/${slug}/wishlist` });
  return columns.map((c) => (c.heading === "Shop" ? { ...c, items: shop } : c));
}

export function storeFooterColumns(slug: string, contact: StoreContact, { open = true, hasAbout = false, grocery = false, shown = GROCERY_SHOWN, shelf }: StoreFooterOptions = {}): FooterColumn[] {
  if (shelf) return shelfFooterColumns(slug, contact, open, hasAbout, shelf);
  if (grocery) return groceryFooterColumns(slug, contact, open, hasAbout, shown);
  const shop: FooterLink[] = !open
    ? []
    : [
        { label: "Shop all", href: `/${slug}/shop` },
        { label: "Wishlist", href: `/${slug}/wishlist` },
        { label: "Cart", href: `/${slug}/cart` },
      ];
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

/** A Grocery store's legal row as drawn: POPIA (GR-data), Terms (GR-terms),
 *  Privacy (GR-privacy) and Store runs on Kgosi. */
export function groceryLegal(slug: string): FooterLink[] {
  const p = helpPaths(slug);
  return [
    { label: "POPIA", href: p.data },
    { label: "Terms", href: p.terms },
    { label: "Privacy", href: p.privacy },
    { label: HELP_WORDS.runsOnKgosi, href: KGOSI_SITE_HREF },
  ];
}

/** The header's search icon before JavaScript loads: the store's own shop
 *  page with its search box; on a Grocery store (no drawn shop page) the
 *  aisles page, where the shell opens the GA-search panel. */
export function storeSearchHref(slug: string, grocery = false): string {
  return `/${slug}/${grocery ? "aisles" : "shop"}${SEARCH_HASH}`;
}

function StoreHeader({ slug, name, logo, categories, showCart, productIds, grocery, shelf, onOpenSearch }: Omit<StoreShellProps, "announcement" | "contact" | "children"> & { onOpenSearch?: () => void }) {
  const { count, openDrawer } = useCart();
  const wishlist = useStoreWishlist(slug, showCart ? productIds : undefined);
  const pathname = usePathname();
  const shopPath = `/${slug}/shop`;
  // Already on the shop page: put the cursor in its search box, keeping the
  // filters in the address. Anywhere else the link takes the shopper there.
  const onSearch = (e: MouseEvent<HTMLAnchorElement>) => {
    // A Grocery store opens its search panel over the page (GA-search).
    if (grocery && onOpenSearch) {
      e.preventDefault();
      onOpenSearch();
      return;
    }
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
      nav={showCart ? storeNav(slug, categories, !!grocery, GROCERY_SHOWN, shelf) : []}
      homeHref={`/${slug}`}
      homeLabel={`${name} home`}
      mark={mark}
      icons={{
        // HD-home's search icon leads to the first category's page; no
        // Categories store draws a search screen yet.
        search: showCart ? (shelf ? (shelf.first?.href ?? `/${slug}/categories`) : storeSearchHref(slug, !!grocery)) : null,
        wishlist: showCart ? `/${slug}/wishlist` : null,
        account: showCart && (grocery || shelf) ? accountPath(slug) : null,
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
  const { slug, name, announcement, contact, brand, showCart = true, hasAbout = false, categoryBar, groceryBag, grocery, shelf, town = "", children } = props;
  const template = !!grocery || !!shelf;
  const pathname = usePathname();
  const [searching, setSearching] = useState(false);
  const openSearch = useCallback(() => setSearching(true), []);
  const closeSearch = useCallback(() => setSearching(false), []);
  // Arriving from the search link's no-JavaScript address opens GA-search.
  useEffect(() => {
    if (grocery && window.location.hash === SEARCH_HASH) setSearching(true);
  }, [grocery]);
  return (
    <div
      className="sm-app"
      {...(template ? { "data-store-cookies": "" } : {})}
      style={brand && "--bg-page" in brand ? { ...brand, background: "var(--bg-page)" } : brand}
    >
      <AnnouncementBar>{announcement}</AnnouncementBar>
      <StoreHeader {...props} showCart={showCart} onOpenSearch={openSearch} />
      {categoryBar && showCart ? <CategoryBar {...categoryBar} current={pathname} /> : null}
      {/* The page brings its own <main>, so the shell's grows as a plain box. */}
      <div className="sm-app__main">{children}</div>
      <Footer
        name={name}
        columns={storeFooterColumns(slug, contact, { open: showCart, hasAbout, grocery: !!grocery, shelf })}
        copyright={`© ${new Date().getFullYear()} ${name}${town.trim() ? ` · ${town.trim()}` : ""}`}
        legal={template ? groceryLegal(slug) : KGOSI_LEGAL}
      />
      {template ? <CookieBanner privacyHref={helpPaths(slug).privacy} /> : null}
      {showCart ? groceryBag ? <GroceryDrawer {...groceryBag} /> : <CartDrawer /> : null}
      {grocery && showCart && searching ? (
        <GrocerySearch items={grocery.searchItems} popular={grocery.popularSearches} browseHref={`/${slug}/aisles`} onClose={closeSearch} />
      ) : null}
    </div>
  );
}
