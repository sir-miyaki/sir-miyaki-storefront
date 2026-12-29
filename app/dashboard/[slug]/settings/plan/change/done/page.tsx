// /dashboard/<slug>/settings/plan/change/done (owner only): FG-done, after
// "Move to Starter". It shows only while a change waits for its first day.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AppFrame } from "@/components/platform/AppFrame";
import { SettingsTabs } from "@/components/platform/SettingsTabs";
import { doneText } from "@/lib/plan-change-words";
import { PageHead } from "../../ui";
import { DoneCard, DoneNote } from "../ui";
import { loadChange } from "../load";
import { Toast } from "../../Toast";

export const metadata: Metadata = { title: "Plan · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function PlanChangedPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { sub, frame, tabs, hrefs } = await loadChange(slug, "/done");
  const next = sub.nextPlan;
  if (!next) redirect(hrefs.plan);
  const t = doneText({ ...sub, nextPlan: next });
  return (
    <AppFrame {...frame}>
      <PageHead title="Plan" />
      <SettingsTabs tabs={tabs} current="Plan" />
      <DoneNote title={t.banner} text={t.note} />
      <DoneCard heading={t.heading} line={t.line} pickHref={hrefs.pick} cancelHref={hrefs.cancel} />
      <Toast>Plan changed</Toast>
    </AppFrame>
  );
}
