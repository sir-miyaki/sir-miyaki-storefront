// Step 2 of the owner sign-up (design FA-details): the account. Someone
// already signed in goes on to the card, after ticking the terms box if their
// account was made without it.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { firstParam } from "@/components/auth/plan-choice";
import { DetailsForm, FormError, TERMS_NEEDED, TermsBox } from "@/components/signup/DetailsForm";
import { BackLink, SignupFrame, StepHead, signupStyles as su } from "@/components/signup/SignupFrame";
import { getViewer } from "@/lib/platform";
import { planKicker, signupPlan, stepHref, termsAccepted } from "@/lib/signup";
import { acceptTermsAction } from "../actions";

export const metadata: Metadata = { title: "Your details · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ plan?: string | string[]; terms?: string | string[] }>;

export default async function DetailsStep({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const plan = signupPlan(firstParam(params.plan));
  const card = stepHref(3, plan);
  const viewer = await getViewer();
  if (viewer && (await termsAccepted(viewer.id))) redirect(card);

  return (
    <SignupFrame step={2}>
      <BackLink href={stepHref(1, plan)} label="Plan" />
      <StepHead kick={planKicker(plan)} title="Your details" lead="You sign in with this email. We send your receipts here too." />
      {viewer ? (
        // Signed in already, with an account made before the terms box.
        <form action={acceptTermsAction} style={{ display: "contents" }}>
          <input type="hidden" name="plan" value={plan.id} />
          <section className={su.card}>
            {firstParam(params.terms) === "needed" ? (
              <FormError id="details-error" text={TERMS_NEEDED} />
            ) : null}
            <TermsBox invalid={firstParam(params.terms) === "needed"} />
          </section>
          <div className={su.actions}>
            <button type="submit" className={`${su.btn} ${su.primary}`}>
              Continue to card
            </button>
          </div>
        </form>
      ) : (
        <DetailsForm next={card} />
      )}
    </SignupFrame>
  );
}
