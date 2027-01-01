// Kgosi How it works page, route /how-it-works (second canvas KW-how-grid):
// a centred heading, the setup board in its own space, the four steps as a
// grid, then the trial call to action.
import type { Metadata } from "next";
import { HowSteps, SetupBoard, howStyles as styles } from "@/components/marketing/HowItWorks";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import { Kicker, SMButton } from "@/components/ui";
import { TRIAL_DAYS } from "@/lib/plans";

export const metadata: Metadata = { title: "How it works · Kgosi" };

export default function HowItWorksPage() {
  return (
    <MarketingShell>
      <section className={styles.pageHead} aria-labelledby="how-page-title">
        <Kicker style={{ display: "block", marginBottom: 14 }}>How it works</Kicker>
        <h1 id="how-page-title" className={styles.pageTitle}>
          From your phone to a proper store.
        </h1>
        <p className={styles.pageSub}>
          Four steps, and you can do every one of them on your phone. Here is what each one looks
          like.
        </p>
      </section>
      <section className={styles.pageSection} aria-label="The steps">
        <SetupBoard />
        <HowSteps />
      </section>
      <section className={styles.cta} aria-labelledby="how-cta-title">
        <Kicker style={{ display: "block", marginBottom: 18 }}>Start today</Kicker>
        <h2 id="how-cta-title" className={styles.ctaTitle}>
          Try it free for {TRIAL_DAYS} days.
        </h2>
        <p className={styles.ctaText}>
          Pick a name, add a few products and link PayFast. You can do it all before lunch.
        </p>
        <div className={styles.ctaActions}>
          <SMButton variant="voltage" size="lg" href="/signup" iconAfter="arrow_forward">
            Start free trial
          </SMButton>
          <SMButton variant="outline" size="lg" href="/pricing">
            See pricing
          </SMButton>
        </div>
      </section>
    </MarketingShell>
  );
}
