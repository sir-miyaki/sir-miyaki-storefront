// GR-delete, then GR-deleted in place (canvas 2, 1440 and 390), and EM-shop-deleted.
import type { Metadata } from "next";
import { DeleteFlow } from "@/components/storefront/account/DeleteFlow";
import { deletePath, detailsPath } from "@/lib/shop/shopper-paths";
import { deleteAction } from "../account-actions";
import { accountPage } from "../account-page";

export const metadata: Metadata = { title: "Delete your account", robots: { index: false } };

export default async function DeletePage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const page = await accountPage(slug, deletePath);
  if (!page) return null;
  const { store, shell } = page;
  return <DeleteFlow action={deleteAction.bind(null, store.slug)} {...shell} storeName={store.name} shopHref={`/${store.slug}`} keepHref={detailsPath(store.slug)} />;
}
