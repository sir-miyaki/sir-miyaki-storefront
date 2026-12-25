// /dashboard: the stores the signed-in person owns or works on.
import Link from "next/link";
import type { Metadata } from "next";
import { AppShell, ui } from "@/components/platform/AppShell";
import { formatDay, openUntil, shownTrialEnd } from "@/lib/billing";
import { getPlan } from "@/lib/plans";
import { requireViewer } from "@/lib/platform";
import { listViewerStores, subscriptionBadge } from "@/lib/dashboard/stores";
import { badgeClass } from "./_components/ui";

function cancelledLine(until: Date | null): string {
  return until ? `Open until ${formatDay(until)}` : "Not taking orders";
}

export const metadata: Metadata = { title: "Your stores · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const viewer = await requireViewer("/dashboard");
  const stores = await listViewerStores(viewer);
  const nav = viewer.role === "kgosi_admin" ? [{ href: "/crm", label: "Kgosi CRM" }] : [];

  return (
    <AppShell area="Your stores" nav={nav} who={viewer.email}>
      <div className={ui.stack}>
        <div className={ui.between}>
          <h1 className={ui.h1}>Your stores</h1>
          {stores.length > 0 ? (
            <Link href="/dashboard/new" className={`${ui.btn} ${ui.btnPrimary}`}>
              Create a store
            </Link>
          ) : null}
        </div>

        {viewer.role === "kgosi_admin" ? (
          <p className={ui.muted}>
            You&apos;re on the Kgosi team. <Link href="/crm">Open the Kgosi CRM</Link>
          </p>
        ) : null}

        {stores.length === 0 ? (
          <section className={ui.card}>
            <h2 className={ui.h2}>Welcome to Kgosi</h2>
            <p className={ui.lead}>
              You don&apos;t have a store yet. Open one in a few minutes: pick a name and an address, and your first 14 days are
              free.
            </p>
            <p>
              <Link href="/dashboard/new" className={`${ui.btn} ${ui.btnPrimary}`}>
                Create your store
              </Link>
            </p>
          </section>
        ) : (
          <ul className={`${ui.grid} ${ui.grid2}`}>
            {stores.map(({ store, role, subscription }) => {
              const badge = subscriptionBadge(subscription);
              if (store.status === "setup") {
                // Card on, not named yet: finish the sign-up, or cancel.
                return (
                  <li key={store.id} className={ui.card}>
                    <div className={ui.stack}>
                      <div className={ui.between}>
                        <h2 className={ui.h3}>
                          <Link href="/signup/store">Not named yet</Link>
                        </h2>
                        <span className={badgeClass(badge.tone)}>{badge.label}</span>
                      </div>
                      {subscription ? (
                        <p className={ui.small}>
                          {getPlan(subscription.plan).name} plan · Free trial ends {formatDay(shownTrialEnd(subscription))}
                        </p>
                      ) : null}
                      <Link href="/signup/store" className={`${ui.btn} ${ui.btnSmall}`}>
                        Finish sign-up
                      </Link>
                      <a href={`/dashboard/${store.slug}/billing`} className={ui.small}>
                        Plan and card
                      </a>
                    </div>
                  </li>
                );
              }
              return (
                <li key={store.id} className={ui.card}>
                  <div className={ui.stack}>
                    <div className={ui.between}>
                      <h2 className={ui.h3}>
                        <a href={`/dashboard/${store.slug}`}>{store.name}</a>
                      </h2>
                      <span className={badgeClass(badge.tone)}>{badge.label}</span>
                    </div>
                    <p className={`${ui.small} ${ui.mono}`}>/{store.slug}</p>
                    <p className={ui.small}>
                      {role === "owner" ? "Owner" : "Staff"}
                      {subscription ? ` · ${getPlan(subscription.plan).name} plan` : ""}
                      {store.status === "on_hold" ? " · On hold" : ""}
                    </p>
                    {subscription && !subscription.complimentary && subscription.status !== "active" ? (
                      <p className={ui.small}>
                        {subscription.status === "cancelled"
                          ? cancelledLine(openUntil(subscription))
                          : `Free trial ends ${formatDay(shownTrialEnd(subscription))}`}
                      </p>
                    ) : null}
                    <a href={`/dashboard/${store.slug}`} className={`${ui.btn} ${ui.btnSmall}`}>
                      Open dashboard
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </AppShell>
  );
}
