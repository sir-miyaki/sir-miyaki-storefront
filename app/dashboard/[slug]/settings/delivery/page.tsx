// /dashboard/<slug>/settings/delivery (owner only): Settings > Delivery
// (build plan step 4; design OS-delivery, phone and computer).
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { SettingsTabs } from "@/components/platform/SettingsTabs";
import { requireStoreAccess } from "@/lib/platform";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { deliveryView } from "@/lib/dashboard/details";
import { settingsTabs } from "@/lib/dashboard/plan-tab";
import { saveDeliveryAction } from "../details/actions";
import { Head } from "../details/ui";
import { DeliveryForm } from "./DeliveryForm";

export const metadata: Metadata = { title: "Delivery · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function DeliveryPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { viewer, store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/settings/delivery`);
  const saved = deliveryView(store);
  return (
    <AppFrame
      {...storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, `/dashboard/${store.slug}/settings`, "Settings")}
      phoneCurrent={`/dashboard/${store.slug}/more`}
    >
      <Head title="Delivery" line="How orders reach your shoppers." />
      <SettingsTabs tabs={settingsTabs(store.slug)} current="Delivery" />
      <DeliveryForm
        key={`${saved.delivery}|${saved.freeFrom}`}
        saved={saved}
        cancelHref={`/dashboard/${store.slug}/settings/delivery`}
        action={saveDeliveryAction.bind(null, store.slug)}
      />
    </AppFrame>
  );
}
