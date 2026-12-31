// /<store>/data/sent/<id>: GR-data-sent (canvas 2, approved). It shows the
// shopper's email, so it opens only by the request's own id, in its own
// store, for an hour after the request (lib/shop/store-help.ts).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DataSentPage } from "@/components/storefront/help/HelpPages";
import { helpPage } from "@/lib/shop/help-page";
import { sentRequest } from "@/lib/shop/store-help";

export const metadata: Metadata = { title: "Request sent", robots: { index: false } };

export default async function StoreDataSentPage({ params }: { params: Promise<{ store: string; id: string }> }) {
  const { store: slug, id } = await params;
  const store = await helpPage(slug);
  if (!store) return null;
  const sent = await sentRequest(store.id, id);
  if (!sent) notFound();
  return <DataSentPage reference={sent.reference} email={sent.email} storeName={store.name} homeHref={`/${store.slug}`} />;
}
