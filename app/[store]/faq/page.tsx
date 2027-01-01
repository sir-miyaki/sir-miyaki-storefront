// /<store>/faq: GR-faq (canvas 2, approved), filled from the store's own delivery settings.
import type { Metadata } from "next";
import { PolicyPage } from "@/components/storefront/help/HelpPages";
import { helpPage } from "@/lib/shop/help-page";
import { helpFacts } from "@/lib/shop/store-help";
import { faqRows } from "@/lib/shop/store-help-words";

export const metadata: Metadata = { title: "FAQ" };

export default async function StoreFaqPage({ params }: { params: Promise<{ store: string }> }) {
  const store = await helpPage((await params).store);
  if (!store) return null;
  return <PolicyPage kicker="Help" title="FAQ" rows={faqRows(helpFacts(store))} />;
}
