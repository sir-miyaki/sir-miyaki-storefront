// The frame and the owner check every Returns page shares: owner only
// (requireStoreAccess with ["owner"]), Orders lit in the menu.
import { requireStoreAccess } from "@/lib/platform";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";

export const returnsPath = (slug: string) => `/dashboard/${slug}/orders/returns`;
export const returnPath = (slug: string, id: string) => `${returnsPath(slug)}/${id}`;
export const cleanSlug = (v: unknown) => (typeof v === "string" && /^[a-z0-9-]{1,40}$/.test(v) ? v : "-");
export const cleanReturnId = (v: unknown) => (typeof v === "string" && /^[a-z0-9]{10,40}$/.test(v) ? v : "-");

export async function ownerReturnFrame(slug: string, here: string) {
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], here);
  const base = `/dashboard/${store.slug}`;
  const frame = storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, `${base}/orders`, "Orders", {
    role,
    newAlerts: await newAlertCount(store),
  });
  return { store, frame };
}
