// /dashboard/<slug>/settings/look (owner only): the store's colours, fonts and
// logo, and whether its dashboard uses them (build plan step 3; designs
// TH-look, TH-look-fallback, TH-look-off, TH-look-saved, TH-look-custom,
// TH-look-logo, TH-look-logo-error, TH-look-fonts, TH-look-save-error and
// TH-look-focus, phone and computer).
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { SettingsTabs } from "@/components/platform/SettingsTabs";
import { requireStoreAccess } from "@/lib/platform";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { isOwnLogoPath, logoInfo, lookPreviewProducts, previewItems, savedLook, swatches } from "@/lib/dashboard/look";
import { settingsTabs } from "@/lib/dashboard/plan-tab";
import { PageHead } from "../plan/ui";
import { removeLogoAction, saveLookAction, setDashboardColoursAction } from "./actions";
import { LookForm } from "./LookForm";

export const metadata: Metadata = { title: "Look · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function LookPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const query = (await searchParams) ?? {};
  const { viewer, store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/settings/look`);
  const saved = savedLook(store);
  const items = previewItems(await lookPreviewProducts(store.id));
  const info = isOwnLogoPath(store.id, store.logoUrl) ? await logoInfo(store.id) : null;
  const logo = info && store.logoUrl ? { src: store.logoUrl, name: info.name, size: info.size, mime: info.mime } : null;

  return (
    <AppFrame
      {...storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, `/dashboard/${store.slug}/settings`, "Settings")}
      phoneCurrent={`/dashboard/${store.slug}/more`}
    >
      <PageHead title="Look" />
      <SettingsTabs tabs={settingsTabs(store.slug)} current="Look" />
      {/* A new key after each save starts the form from the saved look. */}
      <LookForm
        key={`${saved.primary}|${saved.accent}|${saved.background}|${saved.font}|${store.dashboardStoreColours}|${store.logoUrl ?? ""}`}
        saved={saved}
        swatches={swatches(saved)}
        storeName={store.name}
        items={items}
        dashboardOn={store.dashboardStoreColours}
        logo={logo}
        justSaved={query.saved === "1"}
        action={saveLookAction.bind(null, store.slug)}
        switchAction={setDashboardColoursAction.bind(null, store.slug)}
        logoUploadUrl={`/dashboard/${store.slug}/settings/look/logo`}
        lookPath={`/dashboard/${store.slug}/settings/look`}
        removeLogoAction={removeLogoAction.bind(null, store.slug)}
      />
    </AppFrame>
  );
}
