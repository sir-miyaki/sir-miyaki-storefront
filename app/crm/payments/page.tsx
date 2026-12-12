import type { Metadata } from "next";
import { AppShell, ui } from "@/components/platform/AppShell";
import { requireAdmin } from "@/lib/platform";
import { LIST_LIMIT, listPayments } from "@/lib/crm/queries";
import { CRM_AREA, CRM_NAV, formatWhen } from "@/lib/crm/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Payments · Kgosi CRM", robots: { index: false, follow: false } };

export default async function CrmPaymentsPage() {
  const viewer = await requireAdmin("/crm/payments");
  const events = await listPayments();
  return (
    <AppShell area={CRM_AREA} nav={CRM_NAV} who={viewer.email}>
      <p className={ui.eyebrow}>Kgosi CRM</p>
      <h1 className={ui.h1}>Payments</h1>
      <p className={ui.lead}>
        Every PayFast notification Kgosi received, valid or not, newest first. Only the payment status and amount are
        shown from each one.
      </p>
      {events.length === 0 ? (
        <p className={ui.muted}>No payment notifications yet.</p>
      ) : (
        <>
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">Kind</th>
                  <th scope="col">Reference</th>
                  <th scope="col">Valid</th>
                  <th scope="col">Reason</th>
                  <th scope="col">Status</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Date</th>
                </tr>
              </thead>
              <tbody>
                {events.map((p) => (
                  <tr key={p.id}>
                    <td>{p.kind}</td>
                    <td className={ui.mono}>{p.refId}</td>
                    <td>
                      <span className={`${ui.badge} ${p.valid ? ui.badgeOk : ui.badgeDanger}`}>{p.valid ? "Valid" : "Rejected"}</span>
                    </td>
                    <td>{p.reason ?? "—"}</td>
                    <td className={ui.mono}>{p.paymentStatus ?? "—"}</td>
                    <td className={ui.mono}>{p.amountGross ?? "—"}</td>
                    <td>{formatWhen(p.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {events.length >= LIST_LIMIT ? <p className={ui.small}>Showing the newest {LIST_LIMIT}.</p> : null}
        </>
      )}
    </AppShell>
  );
}
