// Shared by the plan change screens (FG-plan, FG-pick, FG-confirm, FG-done):
// the owner check, the frame and the plan. Plans the flow can't change
// (waiting for a card, cancelled, covered by Kgosi, or with no PayFast
// subscription to update) go to today's billing page, as the Plan tab does.
import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireStoreAccess } from "@/lib/platform";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { billingHref, settingsTabs } from "@/lib/dashboard/plan-tab";
import { canChangePlan } from "@/lib/plan-change-words";

export async function loadChange(slug: string, path: string) {
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/settings/plan/change${path}`);
  const sub = store.subscription;
  if (!canChangePlan(sub)) redirect(billingHref(store.slug));
  const base = `/dashboard/${store.slug}/settings/plan/change`;
  return {
    store,
    sub,
    frame: {
      ...storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(sub.plan) }, `/dashboard/${store.slug}/settings`, "Settings", {
        role,
        newAlerts: await newAlertCount(store),
      }),
      phoneCurrent: `/dashboard/${store.slug}/more`,
    },
    tabs: settingsTabs(store.slug),
    hrefs: { plan: base, pick: `${base}/pick`, confirm: `${base}/confirm`, done: `${base}/done`, cancel: `${billingHref(store.slug)}?step=start` },
  };
}

/** Staff on the store, for FG-plan's "Extra staff" row. */
export function staffCount(storeId: string): Promise<number> {
  return prisma.storeMember.count({ where: { storeId, role: "staff" } });
}
