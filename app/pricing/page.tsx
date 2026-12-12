// Kgosi pricing page, route /pricing. Every price, limit and trial number comes
// from lib/plans.ts so this page always matches sign-up and billing.
import Link from "next/link";
import type { Metadata } from "next";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import styles from "@/components/marketing/marketing.module.css";
import { PLANS, REFUND_DAYS, STAFF_SEAT_CENTS, TRIAL_DAYS, formatRand } from "@/lib/plans";

export const metadata: Metadata = { title: "Pricing · Kgosi" };

function staffLine(): string {
  const parts = PLANS.map((plan) => {
    if (plan.maxStaff === 0) return `${plan.name} is for the owner on their own`;
    if (plan.maxStaff === null) return `${plan.name} takes as many as you need`;
    return `${plan.name} takes up to ${plan.maxStaff}`;
  });
  return `${parts.join(", ")}.`;
}

export default function PricingPage() {
  const seat = formatRand(STAFF_SEAT_CENTS);
  return (
    <MarketingShell>
      <section className={styles.hero} aria-labelledby="pricing-title">
        <div className={styles.wrap}>
          <p className={styles.eyebrow}>Pricing</p>
          <h1 id="pricing-title" className={styles.display}>
            One price. No cut.
          </h1>
          <p className={styles.lead}>
            Pick a plan and pay one flat price a month. Every plan starts with a {TRIAL_DAYS}-day
            free trial, and you keep 100% of what you sell.
          </p>
        </div>
      </section>

      <section className={styles.section} aria-label="Plans">
        <div className={styles.wrap}>
          <ul className={`${styles.grid} ${styles.grid3}`}>
            {PLANS.map((plan) => (
              <li key={plan.id} className={`${styles.card} ${styles.planCard}`}>
                <h2 className={styles.planName}>{plan.name}</h2>
                <p className={styles.text}>
                  <span className={styles.price}>{formatRand(plan.priceCents)}</span>
                  <span className={styles.per}>a month</span>
                </p>
                <p className={styles.text}>{plan.blurb}</p>
                <ul className={styles.featureList}>
                  {plan.features.map((feature) => (
                    <li key={feature}>{feature}</li>
                  ))}
                </ul>
                {plan.open ? (
                  <a href={`/signup?plan=${plan.id}`} className={`${styles.btn} ${styles.btnPrimary}`}>
                    Start free trial
                  </a>
                ) : (
                  <p className={styles.planSoon}>Opening later</p>
                )}
              </li>
            ))}
          </ul>
          <p className={styles.note}>
            Kgosi never takes a cut of your sales. PayFast&apos;s own fees on each payment still
            apply, as they would on any store.
          </p>
        </div>
      </section>

      <section className={`${styles.section} ${styles.sectionAlt}`} aria-labelledby="trial-title">
        <div className={`${styles.wrap} ${styles.prose}`}>
          <h2 id="trial-title" className={styles.h2}>
            How the free trial works
          </h2>
          <ul className={styles.list}>
            <li>Every plan comes with a {TRIAL_DAYS}-day free trial.</li>
            <li>
              You add a card through PayFast when you sign up. Nothing is charged during the trial.
            </li>
            <li>
              Your plan starts charging on day {TRIAL_DAYS + 1}, unless you cancel before then.
            </li>
            <li>You can cancel any time in the trial from your dashboard, with one button.</li>
            <li>
              We email you the trial terms when you sign up, and a reminder at least 7 days before
              your first charge.
            </li>
            <li>
              Kgosi takes no cut of your sales, in the trial or after. You keep 100% of what you
              sell.
            </li>
          </ul>
        </div>
      </section>

      <section className={styles.section} aria-labelledby="staff-title">
        <div className={`${styles.wrap} ${styles.prose}`}>
          <h2 id="staff-title" className={styles.h2}>
            Staff users
          </h2>
          <p className={styles.text}>
            Need help running the store? Add staff users for <strong>{seat}</strong> each a month.{" "}
            {staffLine()}
          </p>

          <h2 className={styles.h2}>Yearly billing</h2>
          <p className={styles.text}>Pay yearly: coming soon. For now, every plan is billed monthly.</p>

          <h2 className={styles.h2}>Refunds</h2>
          <p className={styles.text}>
            If you&apos;re not happy within {REFUND_DAYS} days of a charge, ask and we refund that
            charge.{" "}
            <Link href="/refunds" className={styles.textLink}>
              Read the refund policy
            </Link>
          </p>
        </div>
      </section>
    </MarketingShell>
  );
}
