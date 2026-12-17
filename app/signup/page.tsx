// Kgosi sign-up, route /signup?plan=<id>&next=<path>. Shows the chosen plan and
// the trial terms, then the account form. Signed-in people go straight on.
import Link from "next/link";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import styles from "@/components/auth/auth.module.css";
import { AuthSplit } from "@/components/auth/AuthSplit";
import { SignUpForm } from "@/components/auth/SignUpForm";
import { choosePlan, firstParam, trialSummary } from "@/components/auth/plan-choice";
import { isCrmPath, switchHref } from "@/components/auth/destination";
import { getViewer, safeNext } from "@/lib/platform";
import { formatRand } from "@/lib/plans";

export const metadata: Metadata = { title: "Start your free trial · Kgosi" };

type SearchParams = Promise<{ plan?: string | string[]; next?: string | string[] }>;

export default async function SignUpPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const { plan, notOpen } = choosePlan(firstParam(params.plan));
  const next = safeNext(firstParam(params.next), `/dashboard/new?plan=${plan.id}`);

  if (await getViewer()) redirect(next);

  const signinHref = switchHref("/signin", next);

  // The Kgosi team on its way to the CRM gets an account, not a store plan.
  if (isCrmPath(next)) {
    return (
      <MarketingShell>
        <AuthSplit
          kicker="Kgosi CRM"
          title="Create your account"
          titleId="signup-title"
          tabs={[{ label: "Sign in", href: signinHref }, { label: "Create" }]}
          aside={
            <p className={styles.small}>Once your account is made, you go straight back to the Kgosi CRM.</p>
          }
        >
          <SignUpForm next={next} signinHref={signinHref} />
        </AuthSplit>
      </MarketingShell>
    );
  }

  return (
    <MarketingShell>
      <AuthSplit
        kicker="Free trial"
        title="Start your store"
        titleId="signup-title"
        tabs={[{ label: "Sign in", href: signinHref }, { label: "Create" }]}
        aside={
          <aside className={styles.plan} aria-label="Your plan">
            <p className={styles.kicker}>Your plan</p>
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
              <Link href="/pricing">Compare plans</Link>
            </p>
          </aside>
        }
      >
        <SignUpForm next={next} signinHref={signinHref} />
      </AuthSplit>
    </MarketingShell>
  );
}
