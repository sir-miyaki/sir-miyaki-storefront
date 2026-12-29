// /dashboard/<slug>/settings (owner only).
import type { Metadata } from "next";
import { AppShell, ui } from "@/components/platform/AppShell";
import { payfastMode } from "@/lib/payfast";
import { requireStoreAccess } from "@/lib/platform";
import { storeNav } from "@/lib/dashboard/nav";
import { FONT_PAIRINGS, payoutSummary, settingsView } from "@/lib/dashboard/settings";
import { STORE_KINDS } from "@/lib/dashboard/stores";
import { saveSettingsAction } from "../../actions";
import { SettingsForm } from "../../_components/SettingsForm";
import { PayfastWalkthrough } from "@/components/platform/PayfastWalkthrough";

export const metadata: Metadata = { title: "Store settings · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function SettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/settings`);
  const action = saveSettingsAction.bind(null, store.slug);

  return (
    <AppShell area={store.name} nav={storeNav(store.slug, role)} who={viewer.email}>
      <div className={ui.stack}>
        <h1 className={ui.h1}>Settings</h1>
        <PayfastWalkthrough sandbox={payfastMode() === "sandbox"} />
        <section className={ui.card}>
          <SettingsForm
            action={action}
            view={settingsView(store)}
            kinds={(STORE_KINDS as readonly string[]).includes(store.kind) ? STORE_KINDS : [...STORE_KINDS, store.kind]}
            fonts={FONT_PAIRINGS}
            sandbox={payfastMode() === "sandbox"}
            payout={payoutSummary(store).text}
          />
        </section>
      </div>
    </AppShell>
  );
}
