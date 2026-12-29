// /<store>/account: the shopper's account page. GR-account is built by the
// next step-7 helper; until then this page sends everyone to GR-signin, which
// a signed-in shopper can use again without harm.
import { redirect } from "next/navigation";
import { signinPath } from "@/lib/shop/shopper-paths";
import { pageStore } from "./page-store";

export default async function AccountPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await pageStore(slug);
  if (!store) return null;
  redirect(signinPath(store.slug));
}
