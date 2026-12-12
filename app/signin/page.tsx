// Kgosi sign-in, route /signin?next=<path>. For store owners, staff and the
// Kgosi team. Signed-in people go straight on to `next`.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import mk from "@/components/marketing/marketing.module.css";
import styles from "@/components/auth/auth.module.css";
import { SignInForm } from "@/components/auth/SignInForm";
import { firstParam } from "@/components/auth/plan-choice";
import { getViewer, safeNext } from "@/lib/platform";

export const metadata: Metadata = { title: "Sign in · Kgosi" };

type SearchParams = Promise<{ next?: string | string[] }>;

export default async function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const askedNext = firstParam(params.next);
  const next = safeNext(askedNext, "/dashboard");

  if (await getViewer()) redirect(next);

  // Keep a safe `next` when someone switches to sign-up from here.
  const signupHref = askedNext && next === askedNext ? `/signup?next=${encodeURIComponent(next)}` : "/signup";

  return (
    <MarketingShell>
      <section className={mk.hero} aria-labelledby="signin-title">
        <div className={mk.wrap}>
          <p className={mk.eyebrow}>Kgosi</p>
          <h1 id="signin-title" className={mk.display}>
            Sign in
          </h1>
          <p className={mk.lead}>Sign in to run your store.</p>
          <div className={styles.layout}>
            <div className={`${styles.panel} ${styles.narrow}`}>
              <SignInForm next={next} signupHref={signupHref} />
            </div>
          </div>
        </div>
      </section>
    </MarketingShell>
  );
}
