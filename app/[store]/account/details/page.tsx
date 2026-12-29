// GR-details and GR-details-saved (canvas 2, 1440 and 390).
import type { Metadata } from "next";
import Link from "next/link";
import { SMIcon } from "@/components/ui/SMIcon";
import { AccountShell } from "@/components/storefront/account/AccountShell";
import { DetailsForm } from "@/components/storefront/account/AccountPages";
import styles from "@/components/storefront/account/Account.module.css";
import { ACCOUNT_SHOWN } from "@/lib/shop/account-shown";
import { deletePath, detailsPath, emailsPath, passwordPath } from "@/lib/shop/shopper-paths";
import { detailsAction } from "../account-actions";
import { accountPage } from "../account-page";

export const metadata: Metadata = { title: "Your details", robots: { index: false } };

function Row({ href, title, sub }: { href: string; title: string; sub: string }) {
  return (
    <Link href={href} prefetch={false} className={styles.row}>
      <span className={styles.rowText}>
        <span className={styles.nm}>{title}</span>
        <span className={styles.sub}>{sub}</span>
      </span>
      <SMIcon name="chevron_right" />
    </Link>
  );
}

export default async function DetailsPage({ params, searchParams }: { params: Promise<{ store: string }>; searchParams: Promise<{ saved?: string | string[] }> }) {
  const { store: slug } = await params;
  const page = await accountPage(slug, detailsPath);
  if (!page) return null;
  const { store, shopper, shell } = page;
  const saved = (await searchParams).saved === "1";
  return (
    <AccountShell {...shell} current="details">
      {saved ? (
        <div role="status" className={styles.saved}>
          <SMIcon name="check_circle" />
          <span>Your details are saved.</span>
        </div>
      ) : null}
      <div className={styles.head}>
        <h2 className={styles.h2}>Your details</h2>
      </div>
      <div className={styles.w640}>
        <DetailsForm action={detailsAction.bind(null, store.slug)} values={{ firstName: shopper.firstName, lastName: shopper.lastName, email: shopper.email, phone: shopper.phone ?? "" }} />
        <div className={styles.rows}>
          <Row href={passwordPath(store.slug)} title="Password" sub="Change the password you sign in with" />
          <Row href={emailsPath(store.slug)} title="Emails from this store" sub="Order updates, news and offers" />
          {ACCOUNT_SHOWN.yourData ? <Row href={`/${store.slug}/account/data`} title="Your data" sub="Ask for a copy of what this store keeps about you" /> : null}
          <Row href={deletePath(store.slug)} title="Delete account" sub="Close your account here for good" />
        </div>
      </div>
    </AccountShell>
  );
}
