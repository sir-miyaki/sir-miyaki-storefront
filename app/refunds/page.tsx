// Kgosi refund policy, route /refunds. Covers Kgosi's own subscriptions only;
// what shoppers buy from a store is between the shopper and that store.
import type { Metadata } from "next";
import { CONTACT_EMAIL, MarketingShell } from "@/components/marketing/MarketingShell";
import styles from "@/components/marketing/marketing.module.css";
import { REFUND_DAYS, TRIAL_DAYS } from "@/lib/plans";

export const metadata: Metadata = { title: "Refund policy · Kgosi" };

export default function RefundsPage() {
  return (
    <MarketingShell>
      <section className={styles.hero} aria-labelledby="refunds-title">
        <div className={`${styles.wrap} ${styles.prose}`}>
          <p className={styles.eyebrow}>Policy</p>
          <h1 id="refunds-title" className={styles.display}>
            Refund policy
          </h1>
          <p className={styles.lead}>
            If you&apos;re not happy with Kgosi within {REFUND_DAYS} days of a subscription charge,
            ask and we refund that charge.
          </p>
          <p className={styles.meta}>Last updated 12 December 2026</p>
        </div>
      </section>

      <section className={styles.section}>
        <div className={`${styles.wrap} ${styles.prose}`}>
          <h2 className={styles.h2}>Your Kgosi subscription</h2>
          <p className={styles.text}>
            This policy covers what you pay Kgosi for your plan and any staff users. You can ask for
            a refund of any subscription charge within {REFUND_DAYS} days of the day it was charged.
          </p>

          <h2 className={styles.h2}>During the free trial</h2>
          <ul className={styles.list}>
            <li>Nothing is charged during the {TRIAL_DAYS}-day free trial, so there is nothing to refund.</li>
            <li>
              You can cancel any time in the trial from your dashboard, with one button. If you
              cancel before day {TRIAL_DAYS + 1}, you won&apos;t be charged at all.
            </li>
            <li>
              We email you the trial terms when you sign up, and a reminder at least 7 days before
              your first charge.
            </li>
          </ul>

          <h2 className={styles.h2}>How to ask for a refund</h2>
          <p className={styles.text}>
            Email{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className={styles.textLink}>
              {CONTACT_EMAIL}
            </a>{" "}
            from the email address on your Kgosi account, so we know the request is yours. Tell us
            which charge you&apos;d like refunded.
          </p>

          <h2 className={styles.h2}>What this policy doesn&apos;t cover</h2>
          <ul className={styles.list}>
            <li>Subscription charges made more than {REFUND_DAYS} days ago.</li>
            <li>
              Things shoppers buy from a store on Kgosi. Those purchases are between the shopper
              and that store, and each store sets its own returns policy. If you bought something
              from a store, contact the store.
            </li>
          </ul>

          <h2 className={styles.h2}>Questions</h2>
          <p className={styles.text}>
            Write to us at{" "}
            <a href={`mailto:${CONTACT_EMAIL}`} className={styles.textLink}>
              {CONTACT_EMAIL}
            </a>
            .
          </p>
        </div>
      </section>
    </MarketingShell>
  );
}
