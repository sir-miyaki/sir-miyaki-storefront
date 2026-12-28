// /dashboard/<slug>/settings/look (owner only): the store's main colour and
// fonts, and whether its dashboard can use them (build plan step 3; designs
// TH-look and TH-look-fallback, phone and computer).
//
// Not drawn yet, so not built here (asked of the design thread on 26 Dec):
// the "Your dashboard" switch turned off with "Use Kgosi colours instead",
// the saved message, choosing a colour of your own, and a chosen logo. Until
// then Choose logo goes to today's settings page, where the logo is set.
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { SettingsTabs } from "@/components/platform/SettingsTabs";
import { requireStoreAccess } from "@/lib/platform";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { lookPreviewProducts, previewItems, savedLook, swatches } from "@/lib/dashboard/look";
import { settingsTabs } from "@/lib/dashboard/plan-tab";
import { saveLookAction } from "../../../actions";
import { PageHead } from "../plan/ui";
import { LookForm } from "./LookForm";

export const metadata: Metadata = { title: "Look · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function LookPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/settings/look`);
  const saved = savedLook(store);
  const items = previewItems(await lookPreviewProducts(store.id));

  return (
    <AppFrame
      {...storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, `/dashboard/${store.slug}/settings`, "Settings", { role, newAlerts: await newAlertCount(store) })}
      phoneCurrent={`/dashboard/${store.slug}/more`}
    >
      <PageHead title="Look" />
      <SettingsTabs tabs={settingsTabs(store.slug)} current="Look" />
      {/* A new key after each save starts the form from the saved look. */}
      <LookForm
        key={`${saved.primary}|${saved.font}`}
        saved={saved}
        swatches={swatches(saved)}
        storeName={store.name}
        items={items}
        logoHref={`/dashboard/${store.slug}/settings`}
        action={saveLookAction.bind(null, store.slug)}
      />
    </AppFrame>
  );
}
