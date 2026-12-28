// A store's public storefront at kgosi.shop/<slug>, in the original shop's
// design: its AnnouncementBar, Header, Footer and CartDrawer, filled with the
// store's own name, logo, categories and contact links. No sign-in: shoppers
// never need an account.
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { formatRand } from "@/lib/plans";
import { activeProducts, loadStore, type StorefrontStore } from "@/lib/shop/store";
import { brandStyle, facebookUrl, instagramUrl, safeEmail, safeImageSrc, whatsappDigits } from "@/lib/shop/theme";
import { hasAboutBand, storeAnnouncement, storeCategories } from "@/lib/shop/view";
import { StoreShell, type StoreContact } from "@/components/storefront/StoreShell";
import { StoreCartProvider } from "@/components/storefront/StoreCartProvider";
import { OnHold } from "@/components/storefront/OnHold";
import { holdEndedPlans, planEnded } from "@/lib/billing";
import { recordStoreView } from "@/lib/visits";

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

function contactOf(store: StorefrontStore): StoreContact {
  return {
    email: safeEmail(store.contactEmail),
    whatsapp: whatsappDigits(store.whatsapp),
    instagram: instagramUrl(store.instagram),
    facebook: facebookUrl(store.facebook),
  };
}

export default async function StoreLayout({ children, params }: { children: ReactNode; params: Params }) {
  const { store: slug } = await params;
  const store = await loadStore(slug);
  if (!store) notFound();
  // One person opening the store today counts as a visit (no cookie; see lib/visits.ts).
  // The layout runs once per full page load (not on in-store client
  // navigation), and that is intended: visits are counted per person per day,
  // so repeat loads by the same person that day add nothing.
  await recordStoreView(store.id);
  // A cancelled plan that has run out puts the store on hold (it is never
  // deleted); record that so the dashboard and the CRM show it too.
  const ended = store.status === "open" && planEnded(store.subscription);
  if (ended) await holdEndedPlans(store.id);
  const open = store.status !== "on_hold" && !ended;
  const products = open ? await activeProducts(store.id) : [];
  const categories = storeCategories(products)
    .filter((c) => c.value !== "all")
    .map((c) => c.label);
  const shell = {
    slug: store.slug,
    name: store.name,
    logo: safeImageSrc(store.logoUrl),
    announcement: storeAnnouncement(store, formatRand),
    categories,
    contact: contactOf(store),
    brand: brandStyle(store),
    hasAbout: hasAboutBand(store.about),
    productIds: products.map((p) => p.id),
  };
  return (
    <StoreCartProvider slug={store.slug} products={products} deliveryCents={store.deliveryCents}>
      {open ? (
        <StoreShell {...shell}>{children}</StoreShell>
      ) : (
        <StoreShell {...shell} showCart={false}>
          <OnHold name={store.name} />
        </StoreShell>
      )}
    </StoreCartProvider>
  );
}
