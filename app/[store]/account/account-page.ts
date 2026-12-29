// The store and the signed-in shopper behind an account page: a 404 for a
// store without accounts, nothing for a store on hold, and GR-signin (coming
// back to `next`) for a browser with no session in this store.
import { requireShopper, type ShopperView } from "@/lib/shop/shopper-auth";
import { memberSince } from "@/lib/shop/shopper-account";
import { pageStore } from "./page-store";

export interface AccountPage {
  store: { id: string; slug: string; name: string; kind: string };
  shopper: ShopperView;
  /** The mast's name, email and "Member since". */
  shell: { slug: string; name: string; email: string; since: string };
}

export async function accountPage(slug: string, next: (slug: string) => string): Promise<AccountPage | null> {
  const store = await pageStore(slug);
  if (!store) return null;
  const shopper = await requireShopper(store.slug, next(store.slug));
  return { store, shopper, shell: { slug: store.slug, name: `${shopper.firstName} ${shopper.lastName}`, email: shopper.email, since: memberSince(shopper.createdAt) } };
}
