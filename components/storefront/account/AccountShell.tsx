// The frame of every signed-in account page (canvas 2 GR-account,
// GR-details, GR-password, GR-emails, GR-delete, GR-addresses,
// GR-address-new, GR-address-saved; CRM redesign canvas ST-account): the
// mast with the shopper's name, email and "Member since", then the account
// menu beside the page (a row of tabs on a phone). Values as drawn at 1440
// and 390. Menu items whose pages don't exist yet stay hidden
// (lib/shop/account-shown.ts).
import Link from "next/link";
import type { ReactNode } from "react";
import { accountShown, type AccountShown } from "@/lib/shop/account-shown";
import { accountPath, addressesPath, detailsPath } from "@/lib/shop/shopper-paths";
import { buyAgainPath } from "@/lib/shop/buy-again";
import { SignOutButton } from "./AccountPages";
import styles from "./Account.module.css";

export type AccountTab = "orders" | "buyagain" | "addresses" | "returns" | "details";

export interface AccountMenuItem {
  key: AccountTab;
  label: string;
  href: string;
}

/** The drawn menu, in order, without the items still hidden. Returns has no
 *  page yet, so it has no address either. */
export function accountMenu(slug: string, shown: AccountShown = accountShown()): AccountMenuItem[] {
  const items: (AccountMenuItem & { show: boolean })[] = [
    { key: "orders", label: "Orders", href: accountPath(slug), show: shown.menuOrders },
    { key: "buyagain", label: "Buy again", href: buyAgainPath(slug), show: shown.menuBuyAgain },
    { key: "addresses", label: "Addresses", href: addressesPath(slug), show: true },
    { key: "returns", label: "Returns", href: `/${slug}/account/returns`, show: shown.menuReturns },
    { key: "details", label: "Details", href: detailsPath(slug), show: true },
  ];
  return items.filter((i) => i.show).map(({ key, label, href }) => ({ key, label, href }));
}

export function AccountShell({
  slug,
  name,
  email,
  since,
  current,
  shown = accountShown(),
  mast,
  children,
}: {
  slug: string;
  name: string;
  email: string;
  /** "Mar 2026". */
  since: string;
  current: AccountTab;
  shown?: AccountShown;
  /** GN-buyagain's own mast: "Your account" over the page's title, with no
   *  email line; GN-order-detail's: the order, with its "Placed …" line.
   *  Every other page shows the shopper's name. */
  mast?: { kick: string; title: string; line?: string };
  children: ReactNode;
}) {
  return (
    <main>
      <section className={styles.mast}>
        <span className={styles.kick}>{mast ? mast.kick : "Account"}</span>
        <h1 className={`${styles.disp} ${styles.disp40}`}>{mast ? mast.title : name}</h1>
        {mast ? (
          mast.line ? <p className={styles.signedAs}>{mast.line}</p> : null
        ) : (
          <p className={styles.signedAs}>
            {email} · Member since {since}
          </p>
        )}
      </section>
      <section className={styles.acct}>
        <nav aria-label="Account" className={styles.menu}>
          {accountMenu(slug, shown).map((i) => (
            <Link key={i.key} href={i.href} prefetch={false} aria-current={i.key === current ? "page" : undefined} className={i.key === current ? styles.miOn : styles.mi}>
              {i.label}
            </Link>
          ))}
          <SignOutButton slug={slug} />
        </nav>
        <div>{children}</div>
      </section>
    </main>
  );
}
