// /dashboard/<slug>/settings/delivery (owner only): Settings > Delivery
// (build plan step 4; the approved 18 Dec designs OS-delivery and
// OS-delivery-saved, and OS-delivery-error, phone and computer).
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { SettingsTabs } from "@/components/platform/SettingsTabs";
import { requireStoreAccess } from "@/lib/platform";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { deliveryView } from "@/lib/dashboard/details";
import { settingsTabs } from "@/lib/dashboard/plan-tab";
import { saveDeliveryAction } from "../details/actions";
import { Head } from "../details/ui";
import { DeliveryForm } from "./DeliveryForm";

export const metadata: Metadata = { title: "Delivery · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function DeliveryPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const showSaved = (await searchParams)?.saved === "1";
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/settings/delivery`);
  const saved = deliveryView(store);
  return (
    <AppFrame
      {...storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, `/dashboard/${store.slug}/settings`, "Settings", { role, newAlerts: await newAlertCount(store) })}
      phoneCurrent={`/dashboard/${store.slug}/more`}
    >
      <Head title="Delivery" line="How your orders reach shoppers." />
      <SettingsTabs tabs={settingsTabs(store.slug)} current="Delivery" />
      <DeliveryForm
        saved={saved}
        // A good save changes updatedAt, so the form starts fresh from the
        // saved values (no stale error); a failed one keeps what was typed.
        key={store.updatedAt.getTime()}
        showSaved={showSaved}
        action={saveDeliveryAction.bind(null, store.slug)}
      />
    </AppFrame>
  );
}
