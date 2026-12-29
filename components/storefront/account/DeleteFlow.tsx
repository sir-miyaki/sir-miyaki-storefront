"use client";
// GR-delete, then GR-deleted in place once the account is gone (canvas 2,
// 1440 and 390), so the shopper's email never goes in the address bar.
import { useServerForm } from "@/components/platform/serverForm";
import { SMIcon } from "@/components/ui/SMIcon";
import type { DeleteState } from "@/app/[store]/account/account-actions";
import { AccountShell } from "./AccountShell";
import { DeleteForm } from "./AccountPages";
import styles from "./Account.module.css";

export function DeleteFlow({
  action,
  slug,
  storeName,
  name,
  email,
  since,
  shopHref,
  keepHref,
}: {
  action: (prev: DeleteState, form: FormData) => Promise<DeleteState>;
  slug: string;
  storeName: string;
  name: string;
  email: string;
  since: string;
  shopHref: string;
  keepHref: string;
}) {
  const { state, pending, formProps } = useServerForm(action, { errors: {}, deletedEmail: null });
  if (state.deletedEmail) {
    return (
      <main>
        <section className={styles.mast}>
          <span className={styles.kick}>Account deleted</span>
          <h1 className={`${styles.disp} ${styles.disp40}`}>Your account is closed</h1>
          <p className={styles.signedAs} role="status">
            We emailed a confirmation to {state.deletedEmail}.
          </p>
        </section>
        <section className={styles.after}>
          <div className={styles.col}>
            <p className={styles.body15}>Thank you for shopping with {storeName}. You can still shop here as a guest, or make a new account any time.</p>
            <div className={styles.actions}>
              <a href={shopHref} className={`${styles.b} ${styles.solid}`}>
                Back to the shop
                <SMIcon name="arrow_forward" style={{ fontSize: 16 }} />
              </a>
            </div>
          </div>
        </section>
      </main>
    );
  }
  return (
    <AccountShell slug={slug} name={name} email={email} since={since} current="details">
      <div className={styles.head}>
        <h2 className={styles.h2}>Delete your account</h2>
        <p className={styles.lede}>This closes your account at {storeName} only.</p>
      </div>
      <div className={styles.w640}>
        <div className={styles.panel}>
          <div className={styles.panelIn}>
            <span className={styles.nm}>What happens</span>
            <ul className={styles.what}>
              <li>You’re signed out and can’t sign in again with this email unless you make a new account.</li>
              <li>Your saved addresses, wishlist and email choices are deleted.</li>
              <li>The store keeps your order records and receipts, because the law asks shops to keep sales records.</li>
              <li>An order that hasn’t been delivered yet still arrives.</li>
            </ul>
          </div>
        </div>
        <DeleteForm state={state} pending={pending} formProps={formProps} keepHref={keepHref} />
      </div>
    </AccountShell>
  );
}
