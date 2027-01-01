// /<store>/terms: GR-terms (canvas 2, approved), word for word.
import type { Metadata } from "next";
import { PolicyPage } from "@/components/storefront/help/HelpPages";
import { helpPage } from "@/lib/shop/help-page";
import { TERMS_ROWS } from "@/lib/shop/store-help-words";

export const metadata: Metadata = { title: "Terms of service" };

export default async function StoreTermsPage({ params }: { params: Promise<{ store: string }> }) {
  const store = await helpPage((await params).store);
  if (!store) return null;
  return <PolicyPage kicker="Legal" title="Terms of service" rows={TERMS_ROWS} />;
}
