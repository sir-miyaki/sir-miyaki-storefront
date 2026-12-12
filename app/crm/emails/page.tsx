import type { Metadata } from "next";
import { AppShell, ui } from "@/components/platform/AppShell";
import { requireAdmin } from "@/lib/platform";
import { LIST_LIMIT, listEmails } from "@/lib/crm/queries";
import { CRM_AREA, CRM_NAV, formatWhen } from "@/lib/crm/ui";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Emails · Kgosi CRM", robots: { index: false, follow: false } };

export default async function CrmEmailsPage() {
  const viewer = await requireAdmin("/crm/emails");
  const emails = await listEmails();
  return (
    <AppShell area={CRM_AREA} nav={CRM_NAV} who={viewer.email}>
      <p className={ui.eyebrow}>Kgosi CRM</p>
      <h1 className={ui.h1}>Emails</h1>
      <p className={`${ui.notice} ${ui.section}`}>On the test site nothing is sent: emails wait here.</p>
      {emails.length === 0 ? (
        <p className={ui.muted}>No emails yet.</p>
      ) : (
        <>
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">To</th>
                  <th scope="col">Subject</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Store</th>
                  <th scope="col">Send after</th>
                  <th scope="col">Sent</th>
                </tr>
              </thead>
              <tbody>
                {emails.map((e) => (
                  <tr key={e.id}>
                    <td>{e.to}</td>
                    <td>
                      <a href={`/crm/emails/${e.id}`}>{e.subject}</a>
                    </td>
                    <td className={ui.mono}>{e.kind}</td>
                    <td>{e.store ? <a href={`/crm/stores/${e.store.id}`}>{e.store.name}</a> : "—"}</td>
                    <td>{formatWhen(e.sendAfter)}</td>
                    <td>{e.sentAt ? formatWhen(e.sentAt) : "Not yet"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {emails.length >= LIST_LIMIT ? <p className={ui.small}>Showing the newest {LIST_LIMIT}.</p> : null}
        </>
      )}
    </AppShell>
  );
}
