// GR-signup-done (canvas 2, 1440 and 390): right after Create account, for a
// new email and an existing one alike.
import type { Metadata } from "next";
import Link from "next/link";
import { SMIcon } from "@/components/ui/SMIcon";
import styles from "@/components/storefront/account/Account.module.css";
import { getShopper, signupDone } from "@/lib/shop/shopper-auth";
import { redirect } from "next/navigation";
import { aislesHref } from "@/lib/shop/grocery";
import { accountPath, signinPath, welcomePath } from "@/lib/shop/shopper-paths";
import { pageStore } from "../page-store";

export const metadata: Metadata = { title: "Account created", robots: { index: false } };

export default async function WelcomePage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await pageStore(slug);
  if (!store) return null;
  // The words typed at sign-up, on a new and an existing email alike, so the
  // screen never tells the two apart; a signed-in shopper's own otherwise.
  const shopper = (await signupDone()) ?? (await getShopper(store.slug));
  if (!shopper) redirect(signinPath(store.slug, welcomePath(store.slug)));
  return (
    <main>
      <section className={styles.mast}>
        <span className={styles.kick}>Account created</span>
        <h1 className={`${styles.disp} ${styles.disp40}`}>Welcome, {shopper.firstName}</h1>
        <p className={styles.signedAs}>You’re signed in as {shopper.email}.</p>
      </section>
      <section className={styles.after}>
        <div className={styles.col}>
          <p className={styles.body15}>Your account is ready. Next time, sign in with your email and password to see your orders and use your saved addresses.</p>
          <div className={styles.actions}>
            <Link href={aislesHref(store.slug)} prefetch={false} className={`${styles.b} ${styles.solid}`}>
              Start shopping
              <SMIcon name="arrow_forward" style={{ fontSize: 16 }} />
            </Link>
            <Link href={accountPath(store.slug)} prefetch={false} className={`${styles.b} ${styles.out}`}>
              Go to your account
            </Link>
          </div>
        </div>
      </section>
    </main>
  );
}
