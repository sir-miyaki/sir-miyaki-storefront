// /dashboard/<slug>/settings/plan/change/pick (owner only): FG-pick. A plain
// form: Continue opens FG-confirm for the ticked plan.
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { SettingsTabs } from "@/components/platform/SettingsTabs";
import { firstPick, pickOptions } from "@/lib/plan-change-words";
import { PageHead } from "../../ui";
import { BackLink, PickForm } from "../ui";
import { loadChange } from "../load";

export const metadata: Metadata = { title: "Plan · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function PickPlanPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { sub, frame, tabs, hrefs } = await loadChange(slug, "/pick");
  return (
    <AppFrame {...frame}>
      <PageHead title="Plan" />
      <SettingsTabs tabs={tabs} current="Plan" />
      <BackLink href={hrefs.plan} />
      <PickForm action={hrefs.confirm} options={pickOptions(sub)} picked={firstPick(sub)} cancelHref={hrefs.plan} />
    </AppFrame>
  );
}
