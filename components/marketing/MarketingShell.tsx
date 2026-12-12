// Kgosi marketing shell: header, footer and <main> for the public pages
// (home, pricing, about, refund policy). Server component, no client JS: on a
// phone the nav wraps onto its own row under the logo and the trial button.
import Link from "next/link";
import type { ReactNode } from "react";
import { KgosiSeal } from "@/components/brand/KgosiSeal";
import styles from "./marketing.module.css";

export const CONTACT_EMAIL = "hello@kgosi.shop";

const NAV_LINKS = [
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#demo-stores", label: "Demo stores" },
  { href: "/pricing", label: "Pricing" },
  { href: "/about", label: "About" },
  { href: "/signin", label: "Sign in" },
];

const FOOTER_LINKS = [
  { href: "/pricing", label: "Pricing" },
  { href: "/about", label: "About" },
  { href: "/refunds", label: "Refund policy" },
  { href: "/signin", label: "Sign in" },
  { href: `mailto:${CONTACT_EMAIL}`, label: CONTACT_EMAIL },
];

export function MarketingShell({ children }: { children: ReactNode }) {
  return (
    <div className={styles.site}>
      <header className={styles.header}>
        <div className={`${styles.wrap} ${styles.headerInner}`}>
          <Link href="/" className={styles.brand} aria-label="Kgosi home">
            <KgosiSeal className={styles.seal} aria-hidden="true" />
            <span className={styles.wordmark}>KGOSI</span>
          </Link>
          <nav className={styles.nav} aria-label="Main">
            <ul className={styles.navList}>
              {NAV_LINKS.map((link) => (
                <li key={link.href}>
                  <a href={link.href} className={styles.navLink}>
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <Link
            href="/signup"
            className={`${styles.btn} ${styles.btnPrimary} ${styles.btnSmall} ${styles.headerCta}`}
          >
            Start free trial
          </Link>
        </div>
      </header>

      <main className={styles.main}>{children}</main>

      <footer className={styles.footer}>
        <div className={`${styles.wrap} ${styles.footerInner}`}>
          <div>
            <div className={styles.footerBrand}>
              <KgosiSeal className={styles.seal} aria-hidden="true" />
              <span className={styles.wordmark}>KGOSI</span>
            </div>
            <p className={styles.copyright}>© 2026 Kgosi</p>
          </div>
          <nav aria-label="Footer">
            <ul className={styles.footerLinks}>
              {FOOTER_LINKS.map((link) => (
                <li key={link.href}>
                  <a href={link.href}>{link.label}</a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </footer>
    </div>
  );
}

export default MarketingShell;
