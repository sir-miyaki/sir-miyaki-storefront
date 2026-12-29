// /<store>/account: GR-account (canvas 2) and, for Streetwear stores,
// ST-account (CRM redesign canvas). Signed out, it opens GR-signin. Both
// drawings show the shopper's orders here, which come in step 10
// (ACCOUNT_SHOWN.menuOrders); until then the account opens Details.
import { redirect } from "next/navigation";
import { getShopper } from "@/lib/shop/shopper-auth";
import { detailsPath, signinPath } from "@/lib/shop/shopper-paths";
import { pageStore } from "./page-store";

export default async function AccountPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await pageStore(slug);
  if (!store) return null;
  const shopper = await getShopper(store.slug);
  if (!shopper) redirect(signinPath(store.slug));
  redirect(detailsPath(store.slug));
}
