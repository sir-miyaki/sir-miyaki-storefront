// /dashboard/<slug>/settings/plan (owner only): the store's Kgosi plan and
// every payment to Kgosi with its invoice and receipt (build plan step 2;
// designs FP-empty, FP-billing, FP-loading, FP-sent, FP-error, OS-plan-failed, phone and
// computer). A document opens in a drawer (?doc=KGB-0042); "Email it to me"
// comes back with ?sent=1.
//
// Plans with no approved Plan screen yet (waiting for a card, cancelled,
// covered by Kgosi) go to today's billing page until theirs is built.
import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppFrame } from "@/components/platform/AppFrame";
import { SettingsTabs } from "@/components/platform/SettingsTabs";
import { DocumentPage } from "@/components/documents/DocumentPage";
import { trialEndsAt } from "@/lib/billing";
import { requireStoreAccess } from "@/lib/platform";
import { payfastMode } from "@/lib/payfast";
import { publicUrl } from "@/lib/secret";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { billingHref, changePlanHref, dayMonth, drawerText, parseDocParam, planFailed, planSummary, planTabShows, settingsTabs, updateCardHref } from "@/lib/dashboard/plan-tab";
import { loadPlanDocument, planInvoiceSpec, planReceiptSpec } from "@/lib/plan-documents";
import { emailPlanReceiptAction } from "../../../actions";
import { PlanDrawer } from "./PlanDrawer";
import { Payments } from "./payments";
import { Toast } from "./Toast";
import { PageHead, PaymentsLoading, PlanCard, PlanFailedCard } from "./ui";

export const metadata: Metadata = { title: "Plan · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Search = { doc?: string | string[]; sent?: string | string[] };

export default async function PlanPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<Search> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const tab = `/dashboard/${slug}/settings/plan`;
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], tab);
  const sub = store.subscription;
  if (!planTabShows(sub)) redirect(billingHref(store.slug));

  const summary = planSummary(sub);
  // OS-plan-failed draws only the alert and the plan card: no Change plan
  // button and no payments list.
  const failed = planFailed(sub);
  const doc = parseDocParam(sp.doc);
  const ctx = doc ? await loadPlanDocument(store.id, doc.number) : null;
  const sent = sp.sent === "1" ? "Sent to your email" : sp.sent === "limit" ? "Too many tries. Wait a minute, then try again." : null;

  return (
    <AppFrame
      {...storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(sub.plan) }, `/dashboard/${store.slug}/settings`, "Settings", { role, newAlerts: await newAlertCount(store) })}
      phoneCurrent={`/dashboard/${store.slug}/more`}
    >
      <PageHead title="Plan" />
      <SettingsTabs tabs={settingsTabs(store.slug)} current="Plan" />
      {failed ? (
        <PlanFailedCard failed={failed} payHref={updateCardHref(store.slug, sub.payfastToken, payfastMode(), publicUrl())} />
      ) : (
        <>
          <PlanCard summary={summary} changeHref={changePlanHref(store.slug)} />
          <Suspense fallback={<PaymentsLoading />}>
            <Payments storeId={store.id} slug={store.slug} trial={summary.trial} firstPayment={dayMonth(trialEndsAt(sub))} />
          </Suspense>
        </>
      )}
      {doc && ctx ? (
        <PlanDrawer
          kind={doc.kind}
          {...drawerText(store.slug, doc, ctx.payment, ctx.ownerName)}
          closeHref={tab}
          email={emailPlanReceiptAction.bind(null, store.slug, doc.number)}
        >
          <DocumentPage doc={doc.kind === "invoice" ? planInvoiceSpec(ctx) : planReceiptSpec(ctx)} labels="kick" />
        </PlanDrawer>
      ) : null}
      {sent ? <Toast>{sent}</Toast> : null}
    </AppFrame>
  );
}
