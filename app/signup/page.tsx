// Kgosi sign-up, route /signup?plan=<id>&next=<path>. Shows the chosen plan and
// the trial terms, then the account form. Signed-in people go straight on.
import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import mk from "@/components/marketing/marketing.module.css";
import styles from "@/components/auth/auth.module.css";
import { SignUpForm } from "@/components/auth/SignUpForm";
import { choosePlan, firstParam, trialSummary } from "@/components/auth/plan-choice";
import { getViewer, safeNext } from "@/lib/platform";
import { formatRand } from "@/lib/plans";

export const metadata: Metadata = { title: "Start your free trial · Kgosi" };

type SearchParams = Promise<{ plan?: string | string[]; next?: string | string[] }>;

export default async function SignUpPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { plan, notOpen } = choosePlan(firstParam(params.plan));
  const next = safeNext(firstParam(params.next), `/dashboard/new?plan=${plan.id}`);

  if (await getViewer()) redirect(next);

  const signinHref = `/signin?next=${encodeURIComponent(next)}`;

  return (
    <MarketingShell>
      <section className={mk.hero} aria-labelledby="signup-title">
        <div className={mk.wrap}>
          <p className={mk.eyebrow}>Free trial</p>
          <h1 id="signup-title" className={mk.display}>
            Start your store
          </h1>
          <div className={`${styles.layout} ${styles.layoutTwo}`}>
            <aside className={styles.planBox} aria-label="Your plan">
              <p className={styles.planLabel}>Your plan</p>
              <h2 className={styles.planName}>{plan.name}</h2>
              <p className={styles.planPrice}>
                <strong>{formatRand(plan.priceCents)}</strong> a month
              </p>
              <p className={styles.small}>{trialSummary(plan)}</p>
              {notOpen ? (
                <p className={styles.small}>
                  {notOpen.name} is opening later, so we&apos;ve picked {plan.name} for now.
                </p>
              ) : null}
              <p className={styles.small}>
                <Link href="/pricing" className={mk.textLink}>
                  Compare plans
                </Link>
              </p>
            </aside>
            <div className={styles.panel}>
              <SignUpForm next={next} signinHref={signinHref} />
            </div>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
