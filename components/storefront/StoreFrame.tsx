// The storefront's frame: the store's colours and fonts, header with logo or
// name and the cart, the demo note, and the footer with contact links.
import Link from "next/link";
import type { ReactNode } from "react";
import type { StorefrontStore } from "@/lib/shop/store";
import {
  facebookUrl,
  fontPairing,
  instagramUrl,
  safeEmail,
  safeImageSrc,
  themeStyle,
  whatsappDigits,
} from "@/lib/shop/theme";
import { CartLink } from "./CartLink";
import styles from "./storefront.module.css";

export function StoreFrame({
  store,
  showCart = true,
  children,
}: {
  store: StorefrontStore;
  showCart?: boolean;
  children: ReactNode;
}) {
  const logo = safeImageSrc(store.logoUrl);
  const email = safeEmail(store.contactEmail);
  const wa = whatsappDigits(store.whatsapp);
  const ig = instagramUrl(store.instagram);
  const fb = facebookUrl(store.facebook);
  return (
    <div className={styles.frame} style={themeStyle(store)} data-font-pairing={fontPairing(store.fontPairing)}>
      {store.isDemo ? (
        <p className={styles.demoNote} role="note">
          This is a Kgosi demo store. Orders use PayFast&apos;s test mode and nothing is charged.
        </p>
      ) : null}
      <header className={styles.header}>
        <div className={`${styles.wrap} ${styles.headerInner}`}>
          <a href={`/${store.slug}`} className={styles.brand}>
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- owner logos live on other hosts
              <img src={logo} alt={store.name} className={styles.logo} referrerPolicy="no-referrer" />
            ) : (
              store.name
            )}
          </a>
          {showCart ? <CartLink slug={store.slug} /> : null}
        </div>
      </header>
      <main className={styles.main}>
        <div className={styles.wrap}>{children}</div>
      </main>
      <footer className={styles.footer}>
        <div className={styles.wrap}>
          <ul className={styles.footerLinks}>
            {email ? (
              <li>
                <a href={`mailto:${email}`}>{email}</a>
              </li>
            ) : null}
            {wa ? (
              <li>
                <a href={`https://wa.me/${wa}`} rel="noopener noreferrer" target="_blank">
                  WhatsApp
                </a>
              </li>
            ) : null}
            {ig ? (
              <li>
                <a href={ig} rel="noopener noreferrer" target="_blank">
                  Instagram
                </a>
              </li>
            ) : null}
            {fb ? (
              <li>
                <a href={fb} rel="noopener noreferrer" target="_blank">
                  Facebook
                </a>
              </li>
            ) : null}
          </ul>
          <p className={styles.runsOn}>
            <Link href="/">Store runs on Kgosi</Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
