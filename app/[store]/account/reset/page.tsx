// GR-reset (canvas 2, 1440 and 390): opened from EM-shop-reset's link.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ResetForm } from "@/components/storefront/account/AccountForms";
import styles from "@/components/storefront/account/Account.module.css";
import { resetTokenShopper } from "@/lib/shop/shopper-auth";
import { forgotPath } from "@/lib/shop/shopper-paths";
import { resetAction } from "../actions";
import { pageStore } from "../page-store";

export const metadata: Metadata = { title: "Set a new password", robots: { index: false }, referrer: "no-referrer" };

export default async function ResetPage({ params, searchParams }: { params: Promise<{ store: string }>; searchParams: Promise<{ token?: string | string[] }> }) {
  const { store: slug } = await params;
  const store = await pageStore(slug);
  if (!store) return null;
  const { token } = await searchParams;
  // A link used up, past its 30 minutes or from another store: no screen is
  // drawn for it, so GR-forgot, to ask for a new one.
  if (typeof token !== "string" || !(await resetTokenShopper(store.id, token))) redirect(forgotPath(store.slug));
  return (
    <main>
      <section className={styles.split}>
        <div>
          <span className={styles.kick}>Your account</span>
          <h1 className={styles.disp}>Set a new password</h1>
          <p className={styles.intro}>Use at least 12 characters. A short sentence you&apos;ll remember works well.</p>
        </div>
        <ResetForm action={resetAction.bind(null, store.slug)} token={token} />
      </section>
    </main>
  );
}
