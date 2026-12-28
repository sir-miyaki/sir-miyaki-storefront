// The sign-in step that asks for the code, route /signin/two-step?next=<path>
// (design KW-2fa, phone and computer, in the sign-in page's own frame). Only
// shows while a sign-in with a right password is waiting for its code; any
// other visit goes back to sign in.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import { AuthSplit } from "@/components/auth/AuthSplit";
import styles from "@/components/auth/auth.module.css";
import { TwoStepForm } from "@/components/auth/TwoStepForm";
import { firstParam } from "@/components/auth/plan-choice";
import { getViewer, safeNext } from "@/lib/platform";
import { waitingSignIn } from "@/lib/two-step-signin";

export const metadata: Metadata = { title: "Sign in · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ next?: string | string[] }>;

export default async function TwoStepPage({ searchParams }: { searchParams: SearchParams }) {
  const next = safeNext(firstParam((await searchParams).next), "/dashboard");
  if (await getViewer()) redirect(next);
  const signinHref = `/signin?next=${encodeURIComponent(next)}`;
  const waiting = await waitingSignIn();
  if (!waiting) redirect(signinHref);

  return (
    <MarketingShell>
      <AuthSplit
        kicker="Kgosi"
        title="One more step"
        titleId="twostep-title"
        aside={<p className={styles.small}>Two-step sign-in is on for {waiting.email}, so we need a code from your phone too.</p>}
      >
        <TwoStepForm next={next} backupHref={`/signin/two-step?next=${encodeURIComponent(next)}`} signinHref={signinHref} />
      </AuthSplit>
    </MarketingShell>
  );
}
