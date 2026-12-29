// The owner frame for the Products screens: the Products section, the bell's
// new alerts (owner only, as on every owner page) and who is signed in.
import type { StoreAccess } from "@/lib/platform";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { PRODUCT_WORDS } from "@/lib/dashboard/product-words";

export async function productsFrame({ viewer, role, store }: StoreAccess) {
  const person = { name: viewer.name || viewer.email, role: role === "owner" ? ownerRole(store.subscription?.plan) : "Staff" };
  const newAlerts = role === "owner" ? await newAlertCount(store) : 0;
  return storeFrame(store, person, `/dashboard/${store.slug}/products`, PRODUCT_WORDS.frameTitle, { role, newAlerts });
}
