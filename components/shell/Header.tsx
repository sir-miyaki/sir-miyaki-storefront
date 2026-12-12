// Sir Miyaki — site header. Ported from designs/components/storefront.jsx and
// re-bound to the BACKEND.md §2 route map via next/link + active-route
// highlighting. Responsive collapse handled in Header.module.css (README
// §Header): ≤720px wraps to [logo|icons] + scrollable nav strip; >720px is the
// desktop [nav · logo · icons] bar. Cart/wishlist counts are wired in later
// specs; default to 0 here.
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { SMIcon } from "../ui/SMIcon";
import { KgosiSeal } from "../brand/KgosiSeal";
import styles from "./Header.module.css";

const NAV_LINKS: Array<{ label: string; href: string }> = [
  { label: "Shop", href: "/shop" },
  { label: "Drops", href: "/drops" },
  { label: "Lookbook", href: "/lookbook" },
  { label: "Journal", href: "/journal" },
];

export interface HeaderProps {
  cartCount?: number;
  wishCount?: number;
  /** When provided, the bag icon opens the global cart drawer instead of
   *  navigating to /cart (spec 0023 shell wiring). */
  onBag?: () => void;
}

export function Header({ cartCount = 0, wishCount = 0, onBag }: HeaderProps) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    pathname === href || pathname.startsWith(href + "/");

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <nav className={`${styles.nav} sm-noscrollbar`} aria-label="Primary">
          {NAV_LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`${styles.navLink} ${isActive(l.href) ? styles.navLinkActive : ""}`}
            >
              {l.label}
            </Link>
          ))}
        </nav>

        <Link href="/" className={styles.logo}>
          {/* Both brand marks render; CSS shows the one that matches
              <html data-brand> (Sir Miyaki by default, Kgosi when STORE_BRAND=kgosi). */}
          <span className={styles.logoWord}>Sir&nbsp;Miyaki</span>
          <KgosiSeal className={styles.logoSeal} />
        </Link>

        <div className={styles.icons}>
          <Link href="/search" aria-label="Search" className={styles.iconBtn}>
            <SMIcon name="search" size={20} />
          </Link>
          <Link href="/wishlist" aria-label="Wishlist" className={styles.iconBtn}>
            <SMIcon name="favorite" size={20} />
            {wishCount > 0 && <span className={styles.badge}>{wishCount}</span>}
          </Link>
          <Link href="/account" aria-label="Account" className={styles.iconBtn}>
            <SMIcon name="person" size={20} />
          </Link>
          {onBag ? (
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
            <Link href="/cart" aria-label="Cart" className={styles.iconBtn}>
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
