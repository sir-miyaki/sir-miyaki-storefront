// Step 4 of the owner sign-up (design FA-store): name the draft store
// (lib/signup.ts). PayFast sends the owner here once the card is on; the
// banner shows only once PayFast's own notice has confirmed it.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { SignupFrame, StepHead, Ms, signupStyles as su } from "@/components/signup/SignupFrame";
import { StoreForm } from "@/components/signup/StoreForm";
import { STORE_KINDS } from "@/lib/dashboard/stores";
import { requireViewer } from "@/lib/platform";
import { findDraft, firstChargeDay, KIND_LABELS, longDay, siteHost, stepHref, waitForCard } from "@/lib/signup";
import { nameStoreAction } from "../actions";

export const metadata: Metadata = { title: "Name your store · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function StoreStep() {
  const viewer = await requireViewer(stepHref(4));
  const draft = await findDraft(viewer.id);
  // Nothing to name: start again from the plan.
  if (!draft || !draft.subscription) redirect(stepHref(1));
  // Coming back from PayFast, its notice may still be on its way.
  const sub = (await waitForCard(draft.id)) ?? draft.subscription;
  const card = sub.cardAddedAt;

  return (
    <SignupFrame step={4} done={card ? [1, 2, 3] : [1, 2]}>
      {card ? (
        <div role="status" className={su.banner}>
          <Ms name="check_circle" />
          <div className={su.bannerText}>
            <span className={su.bannerTitle}>Card added on PayFast</span>
            <span className={su.bannerLine}>Your trial has started. Nothing is charged until {longDay(firstChargeDay(sub))}.</span>
          </div>
        </div>
      ) : null}
      <StepHead kick="Almost there" title="Name your store" lead="Shoppers see this name and web address." />
      <StoreForm action={nameStoreAction} host={siteHost()} kinds={STORE_KINDS.map((k) => ({ value: k, label: KIND_LABELS[k] }))} />
    </SignupFrame>
  );
}
