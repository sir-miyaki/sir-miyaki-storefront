// GN-slot (canvas 2, approved): a Grocery shopper chooses a delivery time.
// Only Grocery stores with delivery times have this page.
import type { Metadata } from "next";
import dynamic from "next/dynamic";
import { notFound } from "next/navigation";
import { isGroceryKind } from "@/lib/shop/grocery";
import { checkoutPrefill, pickerDays } from "@/lib/shop/grocery-checkout-data";
import { readSlotChoice } from "@/lib/shop/slot-choice";
import { storeSlots } from "@/lib/shop/slots-data";
import { loadStore } from "@/lib/shop/store";
import { keepSlotAction } from "./actions";

// Only Grocery draws this page, so its part loads on its own (lessons).
const SlotPicker = dynamic(() => import("@/components/storefront/grocery-checkout/SlotPicker").then((m) => m.SlotPicker));

export const metadata: Metadata = { title: "Choose a delivery time", robots: { index: false, follow: false } };

export default async function SlotPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store || !isGroceryKind(store.kind)) notFound();
  if (store.status !== "open") return null;
  const slots = await storeSlots(store);
  if (!slots) notFound();
  const now = new Date();
  const [{ days, note }, prefill, choice] = await Promise.all([pickerDays(store.id, slots, now), checkoutPrefill(store.slug), readSlotChoice(store.slug)]);
  return (
    <SlotPicker
      days={days}
      initial={choice}
      note={note}
      addressLine={prefill?.addressLine ?? null}
      deliveryCents={store.deliveryCents}
      collectHref={store.collectionOn ? `/${store.slug}/checkout?how=collect` : null}
      backHref={`/${store.slug}/cart`}
      action={keepSlotAction.bind(null, store.slug)}
    />
  );
}
