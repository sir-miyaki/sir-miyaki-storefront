// /crm: the Kgosi CRM home (CO-overview, CO-overview-p). Kgosi staff only:
// anyone else gets a plain 404, except on the test site while nobody holds
// the Kgosi admin role, where the first signed-in person may claim it.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell, ui } from "@/components/platform/AppShell";
import { adminClaimOpen, getViewer } from "@/lib/platform";
import { CRM_AREA } from "@/lib/crm/ui";
import { storesWithHealth } from "@/lib/crm/health-all";
import { crmRange, loadOverview } from "@/lib/crm/overview";
import { crmNewAlerts } from "@/lib/crm/alerts";
import { viewOf } from "@/lib/dashboard/figures";
import { CrmOverview } from "./_overview/CrmOverview";
import { claimAdminAction } from "./claim-action";
import { ActionForm } from "@/components/platform/serverForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Overview · Kgosi CRM", robots: { index: false, follow: false } };

export default async function CrmHome({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await getViewer();
  if (!viewer) notFound();

  if (viewer.role !== "kgosi_admin") {
    if (!(await adminClaimOpen(viewer.email))) notFound();
    return (
      <AppShell area={CRM_AREA} who={viewer.email}>
        <div className={`${ui.card} ${ui.stack}`} style={{ maxWidth: 620 }}>
          <p className={ui.eyebrow}>Test site only</p>
          <h1 className={ui.h2}>Set up the Kgosi team account</h1>
          <p>
            Nobody runs the Kgosi CRM on this test site yet. If you go ahead, your account ({viewer.email}) becomes
            the Kgosi admin here: you&apos;ll see every store, make new stores for owners and manage their plans.
          </p>
          <p className={ui.muted}>
            This only works once, and only on the test site. The live site never offers it.
          </p>
          <ActionForm action={claimAdminAction}>
            <button type="submit" className={`${ui.btn} ${ui.btnPrimary}`}>
              Make me the Kgosi admin
            </button>
          </ActionForm>
        </div>
      </AppShell>
    );
  }

  const sp = await searchParams;
  const now = new Date();
  const stores = await storesWithHealth(now);
  const [data, newAlerts] = await Promise.all([loadOverview(stores, crmRange(sp.range), now), crmNewAlerts(stores, now)]);
  return <CrmOverview viewer={viewer} figures={data.figures} income={data.income} incomePhone={data.incomePhone} needs={data.needs} view={viewOf(sp.view)} newAlerts={newAlerts} now={now} />;
}
