// The sign-in step that asks for the code, route /signin/two-step?next=<path>
// (designs KW-2fa, KW-2fa-wrong and, with &use=backup, KW-2fa-backup; phone
// and computer: two even columns, no photo). Only
// shows while a sign-in with a right password is waiting for its code; any
// other visit goes back to sign in.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import styles from "@/components/auth/auth.module.css";
import { TwoStepForm } from "@/components/auth/TwoStepForm";
import { firstParam } from "@/components/auth/plan-choice";
import { getViewer, safeNext } from "@/lib/platform";
import { waitingSignIn } from "@/lib/two-step-signin";

export const metadata: Metadata = { title: "Sign in · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ next?: string | string[]; use?: string | string[] }>;

export default async function TwoStepPage({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const next = safeNext(firstParam(sp.next), "/dashboard");
  const backup = firstParam(sp.use) === "backup";
  if (await getViewer()) redirect(next);
  const signinHref = `/signin?next=${encodeURIComponent(next)}`;
  const waiting = await waitingSignIn();
  if (!waiting) redirect(signinHref);

  return (
    <MarketingShell>
      <section className={styles.step} aria-labelledby="twostep-title">
        <div>
          <span className={styles.stepKicker}>Kgosi</span>
          <h1 id="twostep-title" className={styles.stepTitle}>
            One more step
          </h1>
          <p className={styles.stepLine}>Two-step sign-in is on for {waiting.email}, so we need a code from your phone too.</p>
        </div>
        <TwoStepForm
          key={backup ? "backup" : "app"}
          next={next}
          signinHref={signinHref}
          backup={backup}
          otherHref={`/signin/two-step?next=${encodeURIComponent(next)}${backup ? "" : "&use=backup"}`}
        />
      </section>
    </MarketingShell>
  );
}
