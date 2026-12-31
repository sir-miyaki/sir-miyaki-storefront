// /<store>/privacy: GR-privacy (canvas 2, approved), with the store's own name and payment company.
import type { Metadata } from "next";
import { PolicyPage } from "@/components/storefront/help/HelpPages";
import { helpPage } from "@/lib/shop/help-page";
import { privacyRows } from "@/lib/shop/store-help-words";

export const metadata: Metadata = { title: "Privacy notice" };

export default async function StorePrivacyPage({ params }: { params: Promise<{ store: string }> }) {
  const store = await helpPage((await params).store);
  if (!store) return null;
  return <PolicyPage kicker="Legal" title="Privacy notice" rows={privacyRows({ name: store.name, paymentProvider: store.paymentProvider })} />;
}
