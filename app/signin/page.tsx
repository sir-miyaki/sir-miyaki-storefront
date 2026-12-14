// Kgosi sign-in, route /signin?next=<path>. For store owners, staff and the
// Kgosi team. Signed-in people go straight on to `next`.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { MarketingShell } from "@/components/marketing/MarketingShell";
import { AuthSplit } from "@/components/auth/AuthSplit";
import styles from "@/components/auth/auth.module.css";
import { SignInForm } from "@/components/auth/SignInForm";
import { firstParam } from "@/components/auth/plan-choice";
import { isCrmPath, switchHref } from "@/components/auth/destination";
import { getViewer, safeNext } from "@/lib/platform";

export const metadata: Metadata = { title: "Sign in · Kgosi" };

type SearchParams = Promise<{ next?: string | string[] }>;

export default async function SignInPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const askedNext = firstParam(params.next);
  const next = safeNext(askedNext, "/dashboard");

  if (await getViewer()) redirect(next);

  // Keep a safe `next` when someone switches to sign-up from here, so a new
  // account lands back where the visitor was going (the CRM, say).
  const signupHref = switchHref("/signup", askedNext && next === askedNext ? next : null);
  const crm = isCrmPath(next);

  return (
    <MarketingShell>
      <AuthSplit
        kicker="Kgosi"
        title="Sign in"
        titleId="signin-title"
        aside={
          <p className={styles.small}>
            {crm ? "Sign in to the Kgosi CRM." : "Sign in to run your store."} New here? Create an account first,
            and you come straight back.
          </p>
        }
        tabs={[{ label: "Sign in" }, { label: "Create", href: signupHref }]}
      >
        <SignInForm next={next} signupHref={signupHref} />
      </AuthSplit>
    </MarketingShell>
  );
}
