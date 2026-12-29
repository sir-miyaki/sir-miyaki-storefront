// /dashboard/<slug>/settings/plan/change (owner only): FG-plan, the start of
// the plan change, where the Plan tab's "Change plan" goes (approved 28 Dec
// 2026, phone and computer). While a change waits it is FG-plan-waiting
// (approved 29 Dec). "Too many tries" comes back here with ?limit=1.
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { SettingsTabs } from "@/components/platform/SettingsTabs";
import { fgPlanCard } from "@/lib/plan-change-words";
import { PageHead } from "../ui";
import { Toast } from "../Toast";
import { keepOwnerPlanAction } from "../../../../actions";
import { ChangePlanCard, ReceiptsCard, WaitingNote } from "./ui";
import { loadChange, staffCount } from "./load";

export const metadata: Metadata = { title: "Plan · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ChangePlanPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ limit?: string | string[] }> }) {
  const { slug } = await params;
  const sp = await searchParams;
  const { store, sub, frame, tabs, hrefs } = await loadChange(slug, "");
  const c = fgPlanCard(sub, await staffCount(store.id));
  return (
    <AppFrame {...frame}>
      <PageHead title="Plan" />
      <SettingsTabs tabs={tabs} current="Plan" />
      {c.waiting ? <WaitingNote {...c.waiting} action={keepOwnerPlanAction.bind(null, store.slug)} /> : null}
      <ChangePlanCard heading={c.heading} line={c.line} rows={c.rows} pickHref={hrefs.pick} cancelHref={hrefs.cancel} />
      {c.receipts ? <ReceiptsCard text={c.receipts} /> : null}
      {sp.limit === "1" ? <Toast>Too many tries. Wait a minute, then try again.</Toast> : null}
    </AppFrame>
  );
}
