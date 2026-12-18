// /dashboard/new: open a new store with a free trial.
import type { Metadata } from "next";
import { AppShell, ui } from "@/components/platform/AppShell";
import { formatRand, REFUND_DAYS, TRIAL_DAYS } from "@/lib/plans";
import { requireViewer } from "@/lib/platform";
import { publicUrl } from "@/lib/secret";
import { defaultPlanId, openPlans, STORE_KINDS } from "@/lib/dashboard/stores";
import { createStoreAction } from "../actions";
import { CreateStoreForm } from "../_components/CreateStoreForm";

export const metadata: Metadata = { title: "Create your store · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function NewStorePage({ searchParams }: { searchParams: Promise<{ plan?: string | string[] }> }) {
  const sp = await searchParams;
  const asked = typeof sp.plan === "string" ? sp.plan : null;
  const viewer = await requireViewer(asked ? `/dashboard/new?plan=${encodeURIComponent(asked)}` : "/dashboard/new");
  const plans = openPlans().map((p) => ({ id: p.id, name: p.name, price: formatRand(p.priceCents), blurb: p.blurb }));
  let host = "kgosi.shop";
  try {
    host = new URL(publicUrl()).host;
  } catch {
    // keep the default
  }

  return (
    <AppShell area="New store" nav={[{ href: "/dashboard", label: "All stores" }]} who={viewer.email}>
      <div className={ui.stack}>
        <p className={ui.eyebrow}>Step 1 of 2</p>
        <h1 className={ui.h1}>Create your store</h1>
        <p className={ui.lead}>Name your store and pick its address. Next you&apos;ll add a card for after the free trial.</p>
        <section className={ui.card}>
          <CreateStoreForm
            action={createStoreAction}
            plans={plans}
            kinds={STORE_KINDS}
            defaultPlan={defaultPlanId(asked)}
            host={host}
            trialDays={TRIAL_DAYS}
            refundDays={REFUND_DAYS}
          />
        </section>
      </div>
    </AppShell>
  );
}
