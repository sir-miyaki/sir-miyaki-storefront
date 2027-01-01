// /crm/emails: every email Kgosi sent (CE-emails at 1440, CE-emails-p at
// 390). Kgosi staff only (a plain 404 for anyone else). An email's name opens
// its preview in place; an email holding a private link is never shown.
//
// Stand-ins for states the drawing doesn't show (listed in the step 18
// report): no emails yet, and the Not sent and Waiting tags.
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { CrmHead, crmStyles as c } from "@/components/platform/crm/CrmPage";
import { CrmTag } from "@/components/platform/crm/CrmTag";
import { EmailPreview, PreviewLabel, PreviewNone } from "@/components/platform/crm/EmailPreview";
import { requireAdmin } from "@/lib/platform";
import { crmFrame, CRM_LINKS } from "@/lib/crm/frame";
import { storesWithHealth } from "@/lib/crm/health-all";
import { crmNewAlerts } from "@/lib/crm/alerts";
import { listCrmEmails } from "@/lib/crm/emails-page";
import { STATUS_WORD, type EmailStatus } from "@/lib/crm/email-words";
import e from "./emails.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Emails · Kgosi CRM", robots: { index: false, follow: false } };

function Status({ s }: { s: EmailStatus }) {
  return <CrmTag tone={s === "delivered" ? "healthy" : s === "failed" ? "risk" : "attention"}>{STATUS_WORD[s]}</CrmTag>;
}

export default async function CrmEmails() {
  const viewer = await requireAdmin(CRM_LINKS.emails);
  const now = new Date();
  const stores = await storesWithHealth(now);
  const [rows, newAlerts] = await Promise.all([listCrmEmails(), crmNewAlerts(stores, now)]);
  return (
    <AppFrame {...crmFrame(viewer, CRM_LINKS.emails, "Emails", { newAlerts })}>
      <div className={e.page}>
        <CrmHead kick="Kgosi CRM" title="Emails" lead="Every email Kgosi sent. Open one to see it as the owner saw it." titleClass={e.title} />
        {rows.length === 0 ? (
          <section className={e.panel}>
            <p className={e.empty}>No emails yet.</p>
          </section>
        ) : (
          <>
            <span className={c.deskOnly}>
              <section className={e.panel}>
                <div className={e.scroll}>
                  <table className={`${c.t} ${e.table}`}>
                    <thead>
                      <tr>
                        <th scope="col">Email</th>
                        <th scope="col">Store</th>
                        <th scope="col">Status</th>
                        <th scope="col">Sent</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.id}>
                          <td>
                            <PreviewLabel emailId={r.id}>{r.title}</PreviewLabel>
                          </td>
                          <td>{r.storeName}</td>
                          <td>
                            <Status s={r.status} />
                          </td>
                          <td>{r.sent}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
            </span>
            <span className={c.phoneOnly}>
              <ul className={e.cards}>
                {rows.map((r) => (
                  <li key={r.id} className={e.card}>
                    <div className={e.cardTitle}>
                      <PreviewLabel emailId={r.id}>{r.title}</PreviewLabel>
                    </div>
                    <div className={e.line}>
                      <span>Store</span>
                      <span className={e.value}>{r.storeName}</span>
                    </div>
                    <div className={e.line}>
                      <span>Status</span>
                      <span className={e.value}>
                        <Status s={r.status} />
                      </span>
                    </div>
                    <div className={e.line}>
                      <span>Sent</span>
                      <span className={e.value}>{r.sent}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </span>
            <PreviewNone />
            {rows.map((r) => (
              <EmailPreview key={r.id} email={r.preview} />
            ))}
          </>
        )}
      </div>
    </AppFrame>
  );
}
