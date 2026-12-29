// GR-password (canvas 2, 1440 and 390): then GR-reset-done, and EM-shop-password.
import type { Metadata } from "next";
import { AccountShell } from "@/components/storefront/account/AccountShell";
import { PasswordForm } from "@/components/storefront/account/AccountPages";
import styles from "@/components/storefront/account/Account.module.css";
import { detailsPath, forgotPath, passwordPath } from "@/lib/shop/shopper-paths";
import { passwordAction } from "../account-actions";
import { accountPage } from "../account-page";

export const metadata: Metadata = { title: "Change your password", robots: { index: false } };

export default async function PasswordPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const page = await accountPage(slug, passwordPath);
  if (!page) return null;
  const { store, shell } = page;
  return (
    <AccountShell {...shell} current="details">
      <div className={styles.head}>
        <h2 className={styles.h2}>Change your password</h2>
        <p className={styles.lede}>You’ll stay signed in here. Other phones and computers signed in to this account are signed out.</p>
      </div>
      <div className={styles.w480}>
        <PasswordForm action={passwordAction.bind(null, store.slug)} cancelHref={detailsPath(store.slug)} forgotHref={forgotPath(store.slug)} />
      </div>
    </AccountShell>
  );
}
