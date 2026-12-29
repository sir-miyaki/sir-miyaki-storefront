// GR-signedout (canvas 2, 1440 and 390): after Sign out.
import type { Metadata } from "next";
import Link from "next/link";
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "@/components/storefront/account/Account.module.css";
import { aislesHref } from "@/lib/shop/grocery";
import { signinPath } from "@/lib/shop/shopper-paths";
import { pageStore } from "../page-store";

export const metadata: Metadata = { title: "Signed out", robots: { index: false } };

export default async function SignedOutPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await pageStore(slug);
  if (!store) return null;
  return (
    <main>
      <section className={styles.mast}>
        <span className={styles.kick}>Signed out</span>
        <h1 className={`${styles.disp} ${styles.disp40}`}>You’re signed out</h1>
      </section>
      <section className={styles.after}>
        <div className={styles.col}>
          <p className={styles.body15}>Your bag stays on this device. Sign in again to see your orders and saved addresses.</p>
          <div className={styles.actions}>
            <Link href={signinPath(store.slug)} prefetch={false} className={`${styles.b} ${styles.out}`}>
              Sign in
            </Link>
            <Link href={aislesHref(store.slug)} prefetch={false} className={`${styles.b} ${styles.solid}`}>
              Keep shopping
              <SMIcon name="arrow_forward" style={{ fontSize: 16 }} />
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
