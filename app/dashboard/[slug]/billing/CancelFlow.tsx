// The cancel and refund steps on /dashboard/<slug>/billing?step=…, drawn in
// the Plan page's frame (Settings, Plan tab current): FH-start, FH-reason,
// FH-confirm, FH-done, FH-refund and FH-refund-sent, phone and computer.
// The page has already checked that the viewer owns this store.
import { redirect } from "next/navigation";
import type { Store, StoreSubscription } from "@prisma/client";
import { AppFrame } from "@/components/platform/AppFrame";
import { SettingsTabs } from "@/components/platform/SettingsTabs";
import { prisma } from "@/lib/db";
import type { StoreRole, Viewer } from "@/lib/platform";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { changePlanHref, planSummary, planTabShows, settingsTabs } from "@/lib/dashboard/plan-tab";
import { cancelEmailQueued, confirmText, doneText, refundablePayments, type FlowStep } from "@/lib/dashboard/cancel-refund";
import { cancelPlanAction, cancelReasonAction, requestRefundAction } from "../../actions";
import { PageHead, PlanCard } from "../settings/plan/ui";
import { BackLink, CancelConfirm, CancelDone, CancelReason, CancelStart, RefundForm, RefundSent } from "./Flow";

/** How long after a request FH-refund-sent still shows. */
const SENT_SHOWS_MS = 60 * 60_000;

export async function CancelFlow({
  step,
  store,
  sub,
  viewer,
  role,
  pf,
}: {
  step: FlowStep;
  store: Store;
  sub: StoreSubscription | null;
  viewer: Viewer;
  role: StoreRole;
  pf?: string;
}) {
  const billing = `/dashboard/${store.slug}/billing`;
  const planTab = `/dashboard/${store.slug}/settings/plan`;
  const flow = (s: FlowStep) => `${billing}?step=${s}`;
  if (!sub || sub.complimentary) redirect(billing);
  const canCancel = sub.status !== "cancelled";
  // Where a refund step goes back to: the page the owner came from.
  const cancelled = sub.status === "cancelled";
  const refundBack = planTabShows(sub) ? planTab : cancelled ? flow("done") : billing;

  let body: React.ReactNode;
  if (step === "start") {
    if (!canCancel) redirect(billing);
    body = (
      <>
        <BackLink href={planTab}>Plan</BackLink>
        <CancelStart nextHref={flow("reason")} keepHref={planTab} />
      </>
    );
  } else if (step === "reason") {
    if (!canCancel) redirect(billing);
    body = (
      <>
        <BackLink href={flow("start")}>Cancel</BackLink>
        <CancelReason action={cancelReasonAction.bind(null, store.slug)} keepHref={planTab} />
      </>
    );
  } else if (step === "confirm") {
    if (!canCancel) redirect(billing);
    const text = confirmText(sub);
    body = (
      <>
        {planTabShows(sub) ? <PlanCard summary={planSummary(sub)} changeHref={changePlanHref(store.slug)} /> : null}
        <CancelConfirm heading={text.heading} line={text.line} action={cancelPlanAction.bind(null, store.slug)} keepHref={planTab} />
      </>
    );
  } else if (step === "done") {
    if (sub.status !== "cancelled") redirect(billing);
    const [emailed, refundable] = await Promise.all([cancelEmailQueued(store.id, sub.cancelledAt), refundablePayments(store.id)]);
    body = (
      <CancelDone
        text={doneText(sub, emailed)}
        // Undrawn: PayFast not confirming the cancel. Today's billing line.
        note={
          pf === "0"
            ? "PayFast didn't confirm the cancellation straight away. The Kgosi team will finish cancelling it with PayFast, and you won't be charged."
            : undefined
        }
        // Reopening a store isn't built yet: the Plan page (billing) for now.
        reopenHref={planTab}
        refundHref={refundable.length > 0 ? flow("refund") : null}
      />
    );
  } else if (step === "refund") {
    const options = await refundablePayments(store.id);
    // Nothing left to refund has no drawn state: back where they came from.
    if (options.length === 0) redirect(refundBack);
    body = (
      <>
        <BackLink href={refundBack}>Plan</BackLink>
        <RefundForm options={options} action={requestRefundAction.bind(null, store.slug)} cancelHref={refundBack} />
      </>
    );
  } else {
    const recent = await prisma.planRefundRequest.findFirst({
      where: { storeId: store.id, requestedBy: viewer.id, createdAt: { gte: new Date(Date.now() - SENT_SHOWS_MS) } },
      select: { id: true },
    });
    if (!recent) redirect(billing);
    body = <RefundSent backHref={refundBack} />;
  }

  return (
    <AppFrame
      {...storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(sub.plan) }, `/dashboard/${store.slug}/settings`, "Settings", {
        role,
        newAlerts: await newAlertCount(store),
      })}
      phoneCurrent={`/dashboard/${store.slug}/more`}
    >
      <PageHead title="Plan" />
      <SettingsTabs tabs={settingsTabs(store.slug)} current="Plan" />
      {body}
    </AppFrame>
  );
}
