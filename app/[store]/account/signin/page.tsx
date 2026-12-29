// GR-signin (canvas 2, 1440 and 390): a shopper signs in to this store only.
import type { Metadata } from "next";
import { SigninForm } from "@/components/storefront/account/AccountForms";
import styles from "@/components/storefront/account/Account.module.css";
import { forgotPath, safeNext, signupPath } from "@/lib/shop/shopper-paths";
import { signinAction } from "../actions";
import { pageStore } from "../page-store";

export const metadata: Metadata = { title: "Sign in", robots: { index: false } };

export default async function SigninPage({ params, searchParams }: { params: Promise<{ store: string }>; searchParams: Promise<{ next?: string | string[] }> }) {
  const { store: slug } = await params;
  const store = await pageStore(slug);
  if (!store) return null;
  const { next } = await searchParams;
  return (
    <main>
      <section className={styles.split}>
        <div>
          <span className={styles.kick}>Your account</span>
          <h1 className={styles.disp}>Sign in</h1>
          <p className={styles.intro}>See your orders and save your delivery details. Your account here is for {store.name} only.</p>
        </div>
        <SigninForm action={signinAction.bind(null, store.slug)} next={safeNext(store.slug, next)} signupHref={signupPath(store.slug)} forgotHref={forgotPath(store.slug)} />
      </section>
    </main>
  );
}
