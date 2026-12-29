// GR-reset-done (canvas 2, 1440 and 390): the new password is saved and this
// browser is signed in; every other session has ended.
import type { Metadata } from "next";
import Link from "next/link";
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "@/components/storefront/account/Account.module.css";
import { requireShopper } from "@/lib/shop/shopper-auth";
import { accountPath } from "@/lib/shop/shopper-paths";
import { pageStore } from "../../page-store";

export const metadata: Metadata = { title: "Password changed", robots: { index: false } };

export default async function ResetDonePage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await pageStore(slug);
  if (!store) return null;
  await requireShopper(store.slug);
  return (
    <main>
      <section className={styles.split}>
        <div>
          <span className={styles.kick}>Your account</span>
          <h1 className={styles.disp}>Password changed</h1>
          <p className={styles.intro}>You&apos;re signed in. To keep your account safe, we signed you out on your other devices.</p>
        </div>
        <div className={styles.col}>
          <Link href={accountPath(store.slug)} prefetch={false} className={`${styles.b} ${styles.solid} ${styles.lg}`}>
            Go to your account
            <SMIcon name="arrow_forward" style={{ fontSize: 16 }} />
          </Link>
        </div>
      </section>
    </main>
  );
}
