// /crm/alerts: what the bell opens (CO-alerts, CO-alerts-p). Kgosi staff only.
// New shows what came after the last "Mark all as read" and this month's
// read ones under "Earlier this month", as drawn; All also lists the older
// read ones (to 90 days) under that heading.
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { SMIcon } from "@/components/ui/SMIcon";
import { Chips, CrmHead, ResultPanel, crmStyles as c, type ResultRow } from "@/components/platform/crm/CrmPage";
import { CrmTag } from "@/components/platform/crm/CrmTag";
import { requireAdmin } from "@/lib/platform";
import { crmFrame, CRM_LINKS } from "@/lib/crm/frame";
import { storesWithHealth } from "@/lib/crm/health-all";
import { alertDay, crmAlerts, groupCrmAlerts, readCrmSeen, type CrmAlert } from "@/lib/crm/alerts";
import { markCrmAlertsReadAction } from "./actions";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Alerts · Kgosi CRM", robots: { index: false, follow: false } };

function row(a: CrmAlert, isNew: boolean): ResultRow {
  return {
    key: a.key,
    icon: a.icon,
    title: a.title,
    body: [a.storeName, alertDay(a.at), a.detail].filter(Boolean).join(" · "),
    tag: a.tag === "risk" ? <CrmTag tone="risk" icon="warning">At risk</CrmTag> : a.tag === "attention" ? <CrmTag tone="attention" icon="error">Needs attention</CrmTag> : a.tag === "waiting" ? <CrmTag tone="attention" icon="schedule">Waiting</CrmTag> : undefined,
    action: a.action,
    isNew,
  };
}

export default async function CrmAlerts({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireAdmin(CRM_LINKS.alerts);
  const sp = await searchParams;
  const all = (Array.isArray(sp.show) ? sp.show[0] : sp.show) === "all";
  const now = new Date();
  const stores = await storesWithHealth(now);
  const [alerts, seen] = await Promise.all([crmAlerts(stores, now), readCrmSeen(now)]);
  const groups = groupCrmAlerts(alerts, seen, now, all);
  const mark = groups.unread > 0 ? (
    <form action={markCrmAlertsReadAction} className={c.inline}>
      <button type="submit" className={c.btn}>
        <SMIcon name="done_all" />
        Mark all as read
      </button>
    </form>
  ) : null;

  return (
    <AppFrame {...crmFrame(viewer, "", "Alerts", { newAlerts: groups.unread, onAlerts: true, phoneCurrent: "" })}>
      <CrmHead kick="Kgosi CRM · Alerts" title="Alerts" lead="What changed in the stores, newest first. New alerts stay marked until you open them." actions={mark ? <span className={c.deskOnly}>{mark}</span> : undefined} />
      <Chips
        label="Show"
        links={[
          { href: CRM_LINKS.alerts, text: `New (${groups.unread})`, on: !all },
          { href: `${CRM_LINKS.alerts}?show=all`, text: `All (${groups.all})`, on: all },
        ]}
      />
      {mark ? (
        <span className={c.phoneOnly}>
          <span className={c.btnSelf}>{mark}</span>
        </span>
      ) : null}
      {groups.fresh.length > 0 ? <ResultPanel id="alerts-new" title="New" rows={groups.fresh.map((a) => row(a, true))} /> : null}
      {groups.earlier.length > 0 ? <ResultPanel id="alerts-earlier" title="Earlier this month" rows={groups.earlier.map((a) => row(a, false))} /> : null}
      {groups.fresh.length === 0 && groups.earlier.length === 0 ? (
        <section className={c.panel}>
          <div className={c.panelHead}>
            <h2 className={c.h2}>Nothing new</h2>
          </div>
        </section>
      ) : null}
    </AppFrame>
  );
}
