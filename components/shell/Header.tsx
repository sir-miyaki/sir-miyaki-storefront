// Kgosi — site header. Ported from designs/components/storefront.jsx and
// re-bound to the BACKEND.md §2 route map via next/link + active-route
// highlighting. Responsive collapse handled in Header.module.css (README
// §Header): ≤720px wraps to [logo|icons] + scrollable nav strip; >720px is the
// desktop [nav · logo · icons] bar. Cart/wishlist counts are wired in later
// specs; default to 0 here.
"use client";

import Link from "next/link";
import type { MouseEvent, ReactNode } from "react";
import { usePathname } from "next/navigation";
import { SMIcon } from "../ui/SMIcon";
import { KgosiSeal } from "../brand/KgosiSeal";
import styles from "./Header.module.css";

export interface HeaderLink {
  label: string;
  href: string;
}

/** Which round icon buttons sit on the right of the bar. */
export interface HeaderIcons {
  search?: string | null;
  wishlist?: string | null;
  account?: string | null;
  cart?: string | null;
}

const NAV_LINKS: HeaderLink[] = [
  { label: "Shop", href: "/shop" },
  { label: "Drops", href: "/drops" },
  { label: "Lookbook", href: "/lookbook" },
  { label: "Journal", href: "/journal" },
];

const SHOP_ICONS: HeaderIcons = {
  search: "/search",
  wishlist: "/wishlist",
  account: "/account",
  cart: "/cart",
};

export interface HeaderProps {
  /** Links on the left of the bar (the shop's own by default). */
  nav?: HeaderLink[];
  /** Where the centred mark links to. */
  homeHref?: string;
  /** Accessible name of the mark's link; the seal names itself by default. */
  homeLabel?: string;
  /** The centred mark: the Kgosi seal by default, or a store's own logo. */
  mark?: ReactNode;
  /** Icon links on the right; null hides one. */
  icons?: HeaderIcons;
  cartCount?: number;
  wishCount?: number;
  /** When provided, the bag icon opens the global cart drawer instead of
   *  navigating to /cart (spec 0023 shell wiring). */
  onBag?: () => void;
  /** Runs when the search icon is clicked; it may call preventDefault() to
   *  handle the search itself (a store focusing its own search box). */
  onSearch?: (event: MouseEvent<HTMLAnchorElement>) => void;
}

export function Header({
  nav = NAV_LINKS,
  homeHref = "/",
  homeLabel,
  mark,
  icons = SHOP_ICONS,
  cartCount = 0,
  wishCount = 0,
  onBag,
  onSearch,
}: HeaderProps) {
  const pathname = usePathname() ?? "";
  const isActive = (href: string) =>
    !href.includes("#") && (pathname === href || pathname.startsWith(href + "/"));

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <nav className={`${styles.nav} sm-noscrollbar`} aria-label="Primary">
          {/* prefetch off: each nav link would fetch and parse its page's router data after load (fix/pdp-blocking-time). */}
          {nav.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              prefetch={false}
              className={`${styles.navLink} ${isActive(l.href) ? styles.navLinkActive : ""}`}
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <Link href={homeHref} className={styles.logo} aria-label={homeLabel}>
          {mark ?? <KgosiSeal className={styles.logoSeal} />}
        </Link>

        <div className={styles.icons}>
          {icons.search ? (
            <Link href={icons.search} aria-label="Search" className={styles.iconBtn} onClick={onSearch}>
              <SMIcon name="search" size={20} />
            </Link>
          ) : null}
          {icons.wishlist ? (
            <Link href={icons.wishlist} aria-label="Wishlist" className={styles.iconBtn}>
              <SMIcon name="favorite" size={20} />
              {wishCount > 0 && <span className={styles.badge}>{wishCount}</span>}
            </Link>
          ) : null}
          {icons.account ? (
            <Link href={icons.account} aria-label="Account" className={styles.iconBtn}>
              <SMIcon name="person" size={20} />
            </Link>
          ) : null}
          {!icons.cart ? null : onBag ? (
            <button
              type="button"
              aria-label="Cart"
              className={styles.iconBtn}
              onClick={onBag}
            >
              <SMIcon name="shopping_bag" size={20} />
              {cartCount > 0 && <span className={styles.badge}>{cartCount}</span>}
            </button>
          ) : (
            <Link href={icons.cart} aria-label="Cart" className={styles.iconBtn}>
              <SMIcon name="shopping_bag" size={20} />
              {cartCount > 0 && <span className={styles.badge}>{cartCount}</span>}
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

export default Header;
