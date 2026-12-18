import type { Metadata } from "next";
import { AppShell, ui } from "@/components/platform/AppShell";
import { requireAdmin } from "@/lib/platform";
import { PLANS, formatRand } from "@/lib/plans";
import { STORE_KINDS } from "@/lib/crm/stores";
import { CRM_AREA, CRM_NAV } from "@/lib/crm/ui";
import { NewStoreForm } from "./NewStoreForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "New store · Kgosi CRM", robots: { index: false, follow: false } };

export default async function NewStorePage() {
  const viewer = await requireAdmin("/crm/stores/new");
  const plans = PLANS.map((p) => ({
    id: p.id,
    label: `${p.name}, ${formatRand(p.priceCents)} a month${p.open ? "" : " (opening later, Kgosi team only)"}`,
  }));
  return (
    <AppShell area={CRM_AREA} nav={CRM_NAV} who={viewer.email}>
      <p className={ui.eyebrow}>Kgosi CRM</p>
      <h1 className={ui.h1}>New store</h1>
      <p className={ui.lead}>
        Make a store for an owner who doesn&apos;t have a Kgosi account yet. You&apos;ll get a one-time link to send
        them: they sign up with the email address you enter here, then open the link to take over the store.
      </p>
      <NewStoreForm plans={plans} kinds={[...STORE_KINDS]} />
    </AppShell>
  );
}
