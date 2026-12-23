// A store's checkout in the original shop's checkout design (components/storefront/CheckoutForm).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { storeTakesOrders } from "@/lib/billing";
import { storeCanTakePayments } from "@/lib/store-payments";
import { loadStore } from "@/lib/shop/store";
import { PageHead } from "@/app/cart/CartPageView";
import { SMButton } from "@/components/ui";
import { CheckoutForm } from "@/components/storefront/CheckoutForm";
import { checkoutAction } from "./actions";

export const metadata: Metadata = { title: "Checkout" };

export default async function CheckoutPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  const open = storeTakesOrders(store, store.subscription) && storeCanTakePayments(store);
  if (!open) {
    return (
      <main>
        <PageHead kicker="Checkout" title="This store isn't taking orders yet" />
        <section style={{ padding: "32px var(--gutter) 80px", maxWidth: 1100, margin: "0 auto" }}>
          <SMButton variant="solid" size="lg" iconAfter="arrow_forward" href={`/${store.slug}`}>
            Back to the store
          </SMButton>
        </section>
      </main>
    );
  }
  return <CheckoutForm slug={store.slug} isDemo={store.isDemo} action={checkoutAction.bind(null, store.slug)} />;
}
