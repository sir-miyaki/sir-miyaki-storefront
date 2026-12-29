// GR-emails (canvas 2, 1440 and 390): then GR-details-saved, as drawn.
import type { Metadata } from "next";
import { AccountShell } from "@/components/storefront/account/AccountShell";
import { EmailsForm } from "@/components/storefront/account/AccountPages";
import styles from "@/components/storefront/account/Account.module.css";
import { emailsPath } from "@/lib/shop/shopper-paths";
import { emailsAction } from "../account-actions";
import { accountPage } from "../account-page";

export const metadata: Metadata = { title: "Emails from this store", robots: { index: false } };

export default async function EmailsPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const page = await accountPage(slug, emailsPath);
  if (!page) return null;
  const { store, shopper, shell } = page;
  return (
    <AccountShell {...shell} current="details">
      <div className={styles.head}>
        <h2 className={styles.h2}>Emails from this store</h2>
        <p className={styles.lede}>Choose what {store.name} emails you. This only covers this store.</p>
      </div>
      <EmailsForm action={emailsAction.bind(null, store.slug)} backInStock={shopper.backInStockOptIn} news={shopper.newsOptIn} />
    </AccountShell>
  );
}
