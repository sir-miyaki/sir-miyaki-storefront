// Kgosi sign-up, route /signup?plan=<id>. Step 1 of the owner sign-up (design
// FA-plan): pick a plan, then the account (/signup/details) or, for someone
// already signed in, the card (/signup/card).
//
// With ?next=<path> to anywhere else (the Kgosi CRM, a store claim link), it
// is the account form alone, as before: those people aren't starting a store.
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
import { formatRand, PLANS } from "@/lib/plans";
import { Ms, SignupFrame, StepHead, signupStyles as su } from "@/components/signup/SignupFrame";
import { signupPlan, SIGNUP_PATHS } from "@/lib/signup";
import { choosePlanAction } from "./actions";

export const metadata: Metadata = { title: "Start your free trial · Kgosi" };

type SearchParams = Promise<{ plan?: string | string[]; next?: string | string[] }>;

/** True for the paths that mean "start a store", where the sign-up steps run. */
function startsStore(next: string | undefined): boolean {
  if (!next) return true;
  const { pathname } = new URL(safeNext(next, "/dashboard/new"), "https://kgosi.invalid");
  return pathname === "/dashboard/new";
}

export default async function SignUpPage({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  if (startsStore(firstParam(params.next))) return planStep(firstParam(params.plan));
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

/** Step 1 (FA-plan): a form that goes on to the next step with the plan. */
async function planStep(asked: string | undefined) {
  const chosen = signupPlan(asked);
  const signedIn = !!(await getViewer());
  return (
    <SignupFrame step={1}>
      <StepHead
        kick="Start your free trial"
        title="Pick a plan"
        lead="Free for 14 days. Your card is charged on day 15 unless you cancel before then."
      />
      {/* Signed out: on to the account (a plain link with the plan). Signed
          in: the plan step's own action keeps the plan on the draft store. */}
      <form {...(signedIn ? { action: choosePlanAction } : { method: "get", action: SIGNUP_PATHS[2] })} style={{ display: "contents" }}>
        <div role="radiogroup" aria-label="Pick a plan" style={{ display: "contents" }}>
          {PLANS.map((p) => {
            const off = !p.open;
            return (
              <label key={p.id} className={`${su.option} ${off ? su.optionOff : ""}`}>
                <input
                  type="radio"
                  name="plan"
                  value={p.id}
                  defaultChecked={p.id === chosen.id}
                  disabled={off}
                  className={su.hidden}
                />
                <Ms name="radio_button_unchecked" color="#1F4D3A" className={su.iconOff} />
                <Ms name="radio_button_checked" color="#1F4D3A" fill className={su.iconOn} />
                <span className={su.optionBody}>
                  <span className={su.optionName}>
                    {p.name}
                    <span className={su.optionPrice}>{formatRand(p.priceCents)} a month</span>
                  </span>
                  <span className={su.optionBlurb}>{off ? `${p.blurb} Coming soon.` : p.blurb}</span>
                </span>
              </label>
            );
          })}
        </div>
        <p className={su.note}>You keep all of your sales. Kgosi only charges for the plan.</p>
        <div className={su.actions}>
          <button type="submit" className={`${su.btn} ${su.primary}`}>
            Continue
          </button>
        </div>
      </form>
    </SignupFrame>
  );
}
