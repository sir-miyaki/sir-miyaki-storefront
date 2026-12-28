// /dashboard/<slug>/settings/details (owner only): Settings > Store details
// (build plan step 4; designs OS-details-full, OS-details-saved and
// OS-details-error, phone and computer).
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { SettingsTabs } from "@/components/platform/SettingsTabs";
import { requireStoreAccess } from "@/lib/platform";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { detailsView, SELL_KINDS, webAddress } from "@/lib/dashboard/details";
import { settingsTabs } from "@/lib/dashboard/plan-tab";
import { saveDetailsAction } from "./actions";
import { DetailsForm } from "./DetailsForm";
import { Head } from "./ui";

export const metadata: Metadata = { title: "Store details · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function DetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const showSaved = (await searchParams)?.saved === "1";
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/settings/details`);
  const saved = detailsView(store);
  return (
    <AppFrame
      {...storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, `/dashboard/${store.slug}/settings`, "Settings", { role, newAlerts: await newAlertCount(store) })}
      phoneCurrent={`/dashboard/${store.slug}/more`}
    >
      <Head title="Store details" line="Name, address and how shoppers reach you." />
      <SettingsTabs tabs={settingsTabs(store.slug)} current="Store details" />
      <DetailsForm
        saved={{ ...saved }}
        webAddress={webAddress(store.slug)}
        kinds={SELL_KINDS}
        cancelHref={`/dashboard/${store.slug}/settings/details`}
        // A good save changes updatedAt, so the form starts fresh from the
        // saved values (no stale error); a failed one keeps what was typed.
        key={store.updatedAt.getTime()}
        showSaved={showSaved}
        action={saveDetailsAction.bind(null, store.slug)}
      />
    </AppFrame>
  );
}
