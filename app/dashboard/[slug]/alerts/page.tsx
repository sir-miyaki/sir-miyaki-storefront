// /dashboard/<slug>/alerts (owner only): what the bell opens (build plan
// step 3; designs TH-overview-alerts, TH-overview-alerts-none and their
// phone versions; with nothing new there is no Mark all as read, as drawn). The alerts
// come from the store's own data (lib/dashboard/alerts.ts); "Mark all as
// read" is a plain form, so it works without scripts.
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { Actions, ListHead, ListPanel, NoticePanel, resultStyles } from "@/components/owner/ResultList";
import { SMIcon } from "@/components/ui/SMIcon";
import { requireStoreAccess } from "@/lib/platform";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { groupAlerts, storeAlerts, type AlertGroups } from "@/lib/dashboard/alerts";
import { readSeen } from "@/lib/dashboard/alerts-seen";
import { markAllReadAction } from "./actions";

export const metadata: Metadata = { title: "Alerts · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const rows = (list: AlertGroups["fresh"], isNew: boolean) =>
  list.map(({ alert, when }) => ({ key: alert.key, icon: alert.icon, title: alert.title, detail: `${alert.detail} · ${when}`, href: alert.href, isNew }));

export default async function AlertsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = `/dashboard/${slug}/alerts`;
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], page);
  const now = new Date();
  const [alerts, seen] = await Promise.all([storeAlerts(store, now), readSeen(now)]);
  const groups = groupAlerts(alerts, seen, now);
  const frame = storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, `/dashboard/${store.slug}`, "Alerts", {
    role,
    newAlerts: groups.unread,
    onAlerts: true,
  });

  return (
    <AppFrame {...frame}>
      <ListHead kick="Alerts" title="Alerts" lead="What happened in your store, newest first." />
      {groups.fresh.length > 0 ? (
        <>
      <Actions>
        <form action={markAllReadAction.bind(null, store.slug)}>
          <button type="submit" className={resultStyles.btn}>
            <SMIcon name="done_all" />
            Mark all as read
          </button>
        </form>
      </Actions>
      <ListPanel id="alerts-new" title="New" rows={rows(groups.fresh, true)} />
        </>
      ) : (
        <NoticePanel icon="notifications" text="Nothing new." />
      )}
      {groups.earlier.length > 0 ? <ListPanel id="alerts-earlier" title="Earlier this month" rows={rows(groups.earlier, false)} /> : null}
    </AppFrame>
  );
}
