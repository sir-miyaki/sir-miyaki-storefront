import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell, ui } from "@/components/platform/AppShell";
import { adminClaimOpen, requireViewer } from "@/lib/platform";
import { getPlan } from "@/lib/plans";
import { shownTrialEnd } from "@/lib/billing";
import { cleanQuery, listStores, storeStats } from "@/lib/crm/queries";
import { CRM_AREA, CRM_NAV, formatDate, subStatusLabel } from "@/lib/crm/ui";
import { claimAdminAction } from "./claim-action";
import { ActionForm } from "@/components/platform/serverForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Stores · Kgosi CRM", robots: { index: false, follow: false } };

export default async function CrmHome({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const viewer = await requireViewer("/crm");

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
  const q = cleanQuery(Array.isArray(sp.q) ? sp.q[0] : sp.q);
  const [stats, stores] = await Promise.all([storeStats(), listStores(q)]);

  const tiles: Array<[string, number]> = [
    ["Stores", stats.stores],
    ["On trial", stats.trialing],
    ["Paying", stats.paying],
    ["Cancelled", stats.cancelled],
    ["On hold", stats.onHold],
    ["Waiting for a card", stats.waitingForCard],
  ];

  return (
    <AppShell area={CRM_AREA} nav={CRM_NAV} who={viewer.email}>
      <div className={`${ui.row} ${ui.between} ${ui.section}`}>
        <div>
          <p className={ui.eyebrow}>Kgosi CRM</p>
          <h1 className={ui.h1}>Stores</h1>
        </div>
        <Link href="/crm/stores/new" className={`${ui.btn} ${ui.btnPrimary}`}>
          New store
        </Link>
      </div>

      <section className={`${ui.grid} ${ui.grid3} ${ui.section}`} aria-label="Store numbers">
        {tiles.map(([label, value]) => (
          <div key={label} className={`${ui.card} ${ui.cardTight} ${ui.stat}`}>
            <span className={ui.statValue}>{value}</span>
            <span className={ui.statLabel}>{label}</span>
          </div>
        ))}
      </section>

      <form method="get" action="/crm" className={`${ui.row} ${ui.section}`} role="search">
        <label htmlFor="crm-q" className={ui.label}>
          Search stores
        </label>
        <input
          id="crm-q"
          name="q"
          type="search"
          defaultValue={q}
          maxLength={100}
          placeholder="Name, address or owner email"
          className={ui.input}
          style={{ flex: "1 1 240px" }}
        />
        <button type="submit" className={ui.btn}>
          Search
        </button>
        {q ? (
          <Link href="/crm" className={ui.small}>
            Clear
          </Link>
        ) : null}
      </form>

      {stores.length === 0 ? (
        <p className={ui.muted}>{q ? "No stores match that search." : "No stores yet."}</p>
      ) : (
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th scope="col">Store</th>
                <th scope="col">Address</th>
                <th scope="col">Kind</th>
                <th scope="col">Owner</th>
                <th scope="col">Plan</th>
                <th scope="col">Status</th>
                <th scope="col">Trial ends</th>
                <th scope="col">Products</th>
                <th scope="col">Created</th>
              </tr>
            </thead>
            <tbody>
              {stores.map((s) => {
                const sub = s.subscription;
                const badge = subStatusLabel(sub?.status, sub?.complimentary);
                const owners = s.members.map((m) => m.user.email);
                return (
                  <tr key={s.id}>
                    <td>
                      <a href={`/crm/stores/${s.id}`}>{s.name}</a>
                      {s.isDemo ? (
                        <>
                          {" "}
                          <span className={`${ui.badge} ${ui.badgeMuted}`}>Demo</span>
                        </>
                      ) : null}
                      {s.status === "on_hold" ? (
                        <>
                          {" "}
                          <span className={`${ui.badge} ${ui.badgeDanger}`}>On hold</span>
                        </>
                      ) : null}
                    </td>
                    <td className={ui.mono}>kgosi.shop/{s.slug}</td>
                    <td>{s.kind}</td>
                    <td>
                      {owners.length > 0
                        ? owners.join(", ")
                        : s.pendingOwnerEmail
                          ? `Invite pending: ${s.pendingOwnerEmail}`
                          : "—"}
                    </td>
                    <td>{sub ? getPlan(sub.plan).name : "—"}</td>
                    <td>
                      <span className={`${ui.badge} ${ui[badge.tone]}`}>{badge.text}</span>
                    </td>
                    <td>{sub && !sub.complimentary ? formatDate(shownTrialEnd(sub)) : "—"}</td>
                    <td>{s._count.products}</td>
                    <td>{formatDate(s.createdAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </AppShell>
  );
}
