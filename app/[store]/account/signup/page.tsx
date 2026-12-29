// GR-signup (canvas 2, 1440 and 390): a shopper makes an account for this store only.
import type { Metadata } from "next";
import { SignupForm } from "@/components/storefront/account/AccountForms";
import styles from "@/components/storefront/account/Account.module.css";
import { signinPath } from "@/lib/shop/shopper-paths";
import { PRIVACY_HREF, TERMS_HREF } from "@/lib/legal";
import { signupAction } from "../actions";
import { pageStore } from "../page-store";

export const metadata: Metadata = { title: "Create an account", robots: { index: false } };

export default async function SignupPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await pageStore(slug);
  if (!store) return null;
  return (
    <main>
      <section className={`${styles.split} ${styles.splitWide}`}>
        <div>
          <span className={styles.kick}>Your account</span>
          <h1 className={`${styles.disp} ${styles.disp40}`}>Create an account</h1>
          <p className={styles.intro}>Check out faster, follow your orders and keep your delivery addresses. Your account here is for {store.name} only.</p>
        </div>
        <SignupForm action={signupAction.bind(null, store.slug)} storeName={store.name} signinHref={signinPath(store.slug)} termsHref={TERMS_HREF} privacyHref={PRIVACY_HREF} />
      </section>
    </main>
  );
}

