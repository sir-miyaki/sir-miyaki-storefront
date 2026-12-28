// /dashboard/<slug>/settings/details (owner only): Settings > Store details
// (build plan step 4; designs OS-details-full, OS-details-saved and
// OS-details-error, phone and computer).
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { SettingsTabs } from "@/components/platform/SettingsTabs";
import { requireStoreAccess } from "@/lib/platform";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { detailsView, webAddress } from "@/lib/dashboard/details";
import { STORE_KINDS } from "@/lib/dashboard/stores";
import { settingsTabs } from "@/lib/dashboard/plan-tab";
import { saveDetailsAction } from "./actions";
import { DetailsForm } from "./DetailsForm";
import { Head } from "./ui";

export const metadata: Metadata = { title: "Store details · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function DetailsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { viewer, store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/settings/details`);
  const saved = detailsView(store);
  return (
    <AppFrame
      {...storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, `/dashboard/${store.slug}/settings`, "Settings")}
      phoneCurrent={`/dashboard/${store.slug}/more`}
    >
      <Head title="Store details" line="Name, address and how shoppers reach you." />
      <SettingsTabs tabs={settingsTabs(store.slug)} current="Store details" />
      <DetailsForm
        key={Object.values(saved).join("|")}
        saved={{ ...saved }}
        webAddress={webAddress(store.slug)}
        kinds={STORE_KINDS}
        cancelHref={`/dashboard/${store.slug}/settings/details`}
        action={saveDetailsAction.bind(null, store.slug)}
      />
    </AppFrame>
  );
}
