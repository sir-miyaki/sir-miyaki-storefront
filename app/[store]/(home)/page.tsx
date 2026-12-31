// A store's home page in the original shop's design (components/storefront/StoreHome).
import { notFound } from "next/navigation";
import { activeProducts, loadStore } from "@/lib/shop/store";
import { safeImageSrc } from "@/lib/shop/theme";
import { storeCategories, toSMProduct } from "@/lib/shop/view";
import { StoreHome } from "@/components/storefront/StoreHome";
import { GroceryHome } from "@/components/storefront/GroceryHome";
import { isGroceryKind } from "@/lib/shop/grocery";
import { shelfLook } from "@/lib/shop/shelf-looks";
import { storeSets } from "@/lib/shop/shelf-sets-data";
import { ShelfHome, orderByLine } from "@/components/storefront/ShelfHome";
import { groceryShelf } from "@/lib/shop/grocery-data";
import { clock, slotLine } from "@/lib/shop/slots";
import { nextSlot, storeSlots } from "@/lib/shop/slots-data";
import { joinListAction } from "../list-actions";

export default async function StoreHomePage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // A store on hold shows the layout's break page instead.
  if (store.status !== "open") return null;
  if (isGroceryKind(store.kind)) {
    // A Grocery store's home (design GA-home).
    const { aisles, items } = await groceryShelf(store.id);
    // GA-home's Next delivery card: the first time that can still be booked.
    const slots = await storeSlots(store);
    const now = new Date();
    const next = slots ? await nextSlot(store.id, slots, now) : null;
    const nextDelivery =
      slots && next
        ? {
            line: slotLine(next.date, next.slot.startMinute, next.slot.endMinute, now),
            note: `Order by ${clock(slots.rules.cutoffMinute)} for same-day delivery${store.slotArea.trim() ? ` in ${store.slotArea.trim()}` : ""}.`,
            href: `/${store.slug}/checkout/slot`,
          }
        : null;
    return (
      <GroceryHome
        slug={store.slug}
        name={store.name}
        tagline={store.tagline}
        about={store.about}
        heroImage={safeImageSrc(store.heroImageUrl)}
        isDemo={store.isDemo}
        aisles={aisles}
        items={items}
        joinAction={joinListAction.bind(null, store.slug)}
        nextDelivery={nextDelivery}
      />
    );
  }
  const look = shelfLook(store.kind);
  if (look) {
    // A Categories store on the Grocery template (step 16, HD-home).
    const { aisles, items } = await groceryShelf(store.id);
    const [set] = await storeSets(store.id, items);
    // PT-home's Next delivery card: the first time that can still be booked.
    const slots = look.heroCard?.kind === "slot" ? await storeSlots(store) : null;
    const now = new Date();
    const next = slots ? await nextSlot(store.id, slots, now) : null;
    const nextDelivery =
      slots && next ? { line: slotLine(next.date, next.slot.startMinute, next.slot.endMinute, now), note: orderByLine(clock(slots.rules.cutoffMinute), store.freeDeliveryFromCents) } : null;
    return (
      <ShelfHome
        slug={store.slug}
        kind={store.kind}
        name={store.name}
        tagline={store.tagline}
        about={store.about}
        heroImage={safeImageSrc(store.heroImageUrl)}
        isDemo={store.isDemo}
        look={look}
        aisles={aisles}
        items={items}
        joinAction={joinListAction.bind(null, store.slug)}
        freeFromCents={store.freeDeliveryFromCents}
        deliveryNote={store.deliveryNote}
        set={set ?? null}
        nextDelivery={nextDelivery}
        phoneModels={store.phoneModels}
      />
    );
  }
  const products = await activeProducts(store.id);
  return (
    <StoreHome
      slug={store.slug}
      name={store.name}
      kind={store.kind}
      tagline={store.tagline}
      about={store.about}
      heroImage={safeImageSrc(store.heroImageUrl)}
      products={products.map(toSMProduct)}
      categories={storeCategories(products)}
      descriptions={Object.fromEntries(products.map((p) => [p.id, p.description]))}
      joinAction={joinListAction.bind(null, store.slug)}
    />
  );
}
