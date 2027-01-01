// A store's checkout in the original shop's checkout design (components/storefront/CheckoutForm).
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { storeTakesOrders } from "@/lib/billing";
import { storeCanTakePayments } from "@/lib/store-payments";
import { loadStore } from "@/lib/shop/store";
import { PageHead } from "@/app/cart/CartPageView";
import { SMButton } from "@/components/ui";
import { CheckoutForm } from "@/components/storefront/CheckoutForm";
import dynamic from "next/dynamic";
import { isShelfKind } from "@/lib/shop/grocery";
import { groceryShelf } from "@/lib/shop/grocery-data";
import { checkoutPrefill } from "@/lib/shop/grocery-checkout-data";
import { readSlotChoice } from "@/lib/shop/slot-choice";
import { clock, slotLine } from "@/lib/shop/slots";
import { checkSlot, storeSlots } from "@/lib/shop/slots-data";
import { checkoutIpAllowed } from "@/lib/shop/checkout-limit";
import { wantsCollect } from "@/lib/shop/bag-delivery-time";
import { checkoutCollectLine, collectFromLine, openLine } from "@/lib/dashboard/collection";
import { applyCodeAction, checkoutAction } from "./actions";
import { prisma } from "@/lib/db";
import { activeProducts } from "@/lib/shop/store";
import { shelfLook } from "@/lib/shop/shelf-looks";

// Only Grocery draws GN-checkout, so its part loads on its own (lessons).
const GroceryCheckoutForm = dynamic(() =>
  import("@/components/storefront/grocery-checkout/GroceryCheckoutForm").then((m) => m.GroceryCheckoutForm),
);

export const metadata: Metadata = { title: "Checkout" };


export default async function CheckoutPage({
  params,
  searchParams,
}: {
  params: Promise<{ store: string }>;
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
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
  // A Categories store (step 16) checks out on the same page: HD-bag leads to it.
  if (isShelfKind(store.kind)) {
    const now = new Date();
    const slots = await storeSlots(store);
    const [choice, prefill, shelf] = await Promise.all([readSlotChoice(store.slug), checkoutPrefill(store.slug), groceryShelf(store.id)]);
    // The kept time shows only while it can still be booked (checked within
    // the checkout's per-visitor limit; past it, no time shows as kept).
    const kept = slots && choice && checkoutIpAllowed("store-slot", await headers()) ? await checkSlot(store.id, slots, choice.date, choice.slotId, now) : null;
    const slot =
      kept?.ok && choice ? { date: choice.date, slotId: choice.slotId, line: slotLine(choice.date, kept.slot.startMinute, kept.slot.endMinute, now) } : null;
    const query = (await searchParams) ?? {};
    // Collection only while the owner has it on (OC-settings); the server checks it again.
    const collectLine = store.collectionOn ? checkoutCollectLine(store) : null;
    const collectFrom = store.collectionOn ? { place: collectFromLine(store.name, store.collectionWhere), open: openLine(store.collectionWhen) } : null;
    // A gift store's wrap and "Send it ahead" fee (step 16, GF-gift, GF-bag, TY-gift).
    const giftOn = !!shelfLook(store.kind)?.gift && store.giftMessageMax > 0;
    const [wraps, products] = giftOn
      ? await Promise.all([prisma.storeGiftWrap.findMany({ where: { storeId: store.id }, orderBy: { sortOrder: "asc" }, select: { id: true, priceCents: true } }), activeProducts(store.id)])
      : [[], []];
    const gift = giftOn
      ? {
          slug: store.slug,
          wraps,
          splitShipCents: store.splitShipCents ?? null,
          made: Object.fromEntries(products.map((p) => [p.id, (p.makeDays ?? 0) > 0])),
          shortNames: Object.fromEntries(products.map((p) => [p.id, p.shortName])),
        }
      : null;
    return (
      <GroceryCheckoutForm
        prefill={prefill ? { ...prefill, province: prefill.province || "Gauteng" } : null}
        slot={slot}
        slotHref={slots ? `/${store.slug}/checkout/slot` : null}
        collect={collectLine}
        collectFrom={collectFrom}
        sameDayBy={slots ? clock(slots.rules.cutoffMinute) : null}
        initialHow={wantsCollect(query) ? "collect" : "deliver"}
        groups={Object.fromEntries(shelf.items.map((i) => [i.id, i.group]))}
        slug={store.slug}
        action={checkoutAction.bind(null, store.slug)}
        applyCode={applyCodeAction.bind(null, store.slug)}
        gift={gift}
      />
    );
  }
  return <CheckoutForm slug={store.slug} isDemo={store.isDemo} action={checkoutAction.bind(null, store.slug)} />;
}
