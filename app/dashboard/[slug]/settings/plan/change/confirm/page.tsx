// /dashboard/<slug>/settings/plan/change/confirm?plan=starter (owner only):
// FG-confirm, the dialog over FG-plan. A plan that can't be picked (the
// store's own, a closed one, or "Pay yearly", whose confirm screen isn't
// drawn yet) goes back to FG-pick. With ?error=1 it is FG-confirm-error
// (approved 29 Dec): PayFast refused or the change failed.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppFrame } from "@/components/platform/AppFrame";
import { SettingsTabs } from "@/components/platform/SettingsTabs";
import { confirmText, fgPlanCard, pickAllowed } from "@/lib/plan-change-words";
import { changeOwnerPlanAction } from "../../../../../actions";
import { PageHead } from "../../ui";
import { ChangePlanCard, ConfirmDialog, ReceiptsCard } from "../ui";
import { loadChange, staffCount } from "../load";

export const metadata: Metadata = { title: "Plan · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ConfirmPlanPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ plan?: string | string[]; error?: string | string[] }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { store, sub, frame, tabs, hrefs } = await loadChange(slug, "/confirm");
  const target = typeof sp.plan === "string" ? sp.plan : "";
  if (!pickAllowed(sub, target)) redirect(hrefs.pick);
  const c = fgPlanCard(sub, await staffCount(store.id));
  const d = confirmText(sub, target);
  return (
    <AppFrame {...frame}>
      <PageHead title="Plan" />
      <SettingsTabs tabs={tabs} current="Plan" />
      <ChangePlanCard heading={c.heading} line={c.line} rows={c.rows} pickHref={hrefs.pick} cancelHref={hrefs.cancel} />
      {c.receipts ? <ReceiptsCard text={c.receipts} /> : null}
      <ConfirmDialog {...d} closeHref={hrefs.plan} plan={target} error={sp.error === "1" ? d.error : null} action={changeOwnerPlanAction.bind(null, store.slug)} />
    </AppFrame>
  );
}
