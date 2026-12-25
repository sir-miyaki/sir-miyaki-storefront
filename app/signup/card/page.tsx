// Step 3 of the owner sign-up (design FA-card): the card goes on PayFast's
// own page. Opens the person's draft store (lib/signup.ts) for PayFast's form;
// PayFast sends them back to the store step once the card is on.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { firstParam } from "@/components/auth/plan-choice";
import { BackLink, Ms, SignupFrame, StepHead, signupStyles as su } from "@/components/signup/SignupFrame";
import { cardForm } from "@/lib/billing";
import { getViewer } from "@/lib/platform";
import { formatRand } from "@/lib/plans";
import { MAX_OWNED_STORES } from "@/lib/dashboard/stores";
import { findDraft, firstChargeDay, longDay, ownedStoreCount, planKicker, shortDay, signupPlan, startDraft, stepHref, termsAccepted } from "@/lib/signup";

export const metadata: Metadata = { title: "Add your card · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type SearchParams = Promise<{ plan?: string | string[] }>;

// "← Your details" goes back to the plan step: the account is already made
// (the details step sends a signed-in owner straight back here), and the plan
// is what an owner can still change.
export default async function CardStep({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const asked = signupPlan(firstParam(params.plan));
  const viewer = await getViewer();
  // The account and the terms come first.
  if (!viewer || !(await termsAccepted(viewer.id))) redirect(stepHref(2, asked));

  // Loading this page never changes a plan (the plan step's own form does).
  // It opens a draft only for a first store: someone who already owns one
  // picks the plan again first, so going back after naming a store doesn't
  // quietly open another draft.
  const owned = (await findDraft(viewer.id)) ? 0 : await ownedStoreCount(viewer.id);
  if (owned > 0 && owned < MAX_OWNED_STORES) redirect(stepHref(1, asked));
  const draft = await startDraft(viewer.id, asked);
  if (!draft.ok) {
    return (
      <SignupFrame step={3}>
        <BackLink href={stepHref(1, asked)} label="Your details" />
        <StepHead kick={planKicker(asked)} title="Add your card" lead={null} />
        <p className={su.note} role="alert">
          You can own up to {MAX_OWNED_STORES} stores. Ask the Kgosi team if you need more.
        </p>
      </SignupFrame>
    );
  }
  const { store, subscription } = draft;
  // The card is already on: name the store.
  if (subscription.cardAddedAt) redirect(stepHref(4));

  const plan = signupPlan(subscription.plan);
  const day = firstChargeDay(subscription);
  const price = formatRand(subscription.amountCents);
  const form = cardForm(store, subscription, viewer.email);

  return (
    <SignupFrame step={3}>
      <BackLink href={stepHref(1, plan)} label="Your details" />
      <StepHead kick={planKicker(plan)} title="Add your card" lead={null} />
      <section className={su.card}>
        <div className={su.secure}>
          <Ms name="lock" size={28} color="#1F4D3A" />
          <div className={su.secureText}>
            <span className={su.secureTitle}>You add your card on PayFast&apos;s own page</span>
            <span className={su.secureLine}>
              Kgosi never sees or keeps your card number. PayFast keeps it safe and charges {price} on {longDay(day)}, unless you cancel
              before then.
            </span>
          </div>
        </div>
        <dl className={su.charges}>
          <dt>Today</dt>
          <dd>R0</dd>
          <dt>From {shortDay(day)}</dt>
          <dd>{price} a month</dd>
        </dl>
      </section>
      <div className={su.actions}>
        {form ? (
          <form method="post" action={form.action}>
            {form.fields.map(([name, value]) => (
              <input key={name} type="hidden" name={name} value={value} />
            ))}
            <button type="submit" className={`${su.btn} ${su.primary}`}>
              <Ms name="open_in_new" />
              Go to PayFast
            </button>
          </form>
        ) : (
          <button type="button" className={`${su.btn} ${su.primary}`} disabled aria-describedby="card-off">
            <Ms name="open_in_new" />
            Go to PayFast
          </button>
        )}
      </div>
      {form ? (
        <p className={su.small}>PayFast sends you back here once your card is added.</p>
      ) : (
        <p id="card-off" className={su.small}>
          Adding a card isn&apos;t switched on on this test site yet.
        </p>
      )}
    </SignupFrame>
  );
}
