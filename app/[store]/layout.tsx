// A store's public storefront at kgosi.shop/<slug>. No sign-in: shoppers
// never need an account.
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { loadStore } from "@/lib/shop/store";
import { StoreFrame } from "@/components/storefront/StoreFrame";
import { OnHold } from "@/components/storefront/OnHold";
import { holdEndedPlans, planEnded } from "@/lib/billing";

type Params = Promise<{ store: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) return {};
  return {
    title: { default: store.name, template: `%s | ${store.name}` },
    description: store.tagline || `Shop ${store.name}.`,
  };
}

export default async function StoreLayout({ children, params }: { children: ReactNode; params: Params }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A cancelled plan that has run out puts the store on hold (it is never
  // deleted); record that so the dashboard and the CRM show it too.
  const ended = store.status === "open" && planEnded(store.subscription);
  if (ended) await holdEndedPlans(store.id);
  if (store.status === "on_hold" || ended) {
    return (
      <StoreFrame store={store} showCart={false}>
        <OnHold name={store.name} />
      </StoreFrame>
    );
  }
  return <StoreFrame store={store}>{children}</StoreFrame>;
}
