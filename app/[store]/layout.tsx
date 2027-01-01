// A store's public storefront at kgosi.shop/<slug>, in the original shop's
// design: its AnnouncementBar, Header, Footer and CartDrawer, filled with the
// store's own name, logo, categories and contact links. No sign-in: shoppers
// never need an account.
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { preload } from "react-dom";
import { SHOP_HERO_IMAGE, heroPreload } from "@/lib/responsive-image";
import { formatRand } from "@/lib/plans";
import { activeProducts, loadStore, storefrontShows, type StorefrontStore } from "@/lib/shop/store";
import { brandStyle, facebookUrl, instagramUrl, safeEmail, safeImageSrc, whatsappDigits } from "@/lib/shop/theme";
import { hasAboutBand, isStoreHome, storeAnnouncement, storeCategories } from "@/lib/shop/view";
import { StoreShell, type StoreContact } from "@/components/storefront/StoreShell";
import { StoreCartProvider } from "@/components/storefront/StoreCartProvider";
import { OnHold } from "@/components/storefront/OnHold";
import { chargeOverdue, holdEndedPlans, holdUnpaidPlans, planEnded } from "@/lib/billing";
import { recordStoreView } from "@/lib/visits";
import { countingAllowed } from "@/lib/visit-consent";
import { GroceryOnHold } from "@/components/storefront/help/HelpPages";
import { DEMO_POPULAR_SEARCHES, aisleHref, aislesHref, groceryItem, isCategoryShelfKind, isGroceryKind, isShelfKind } from "@/lib/shop/grocery";
import { shelfLook } from "@/lib/shop/shelf-looks";
import { storeAisles } from "@/lib/shop/store";
import { productHref } from "@/lib/shop/view";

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
  // One person opening the store today counts as a visit, once they say OK (lib/visits.ts).
  // The layout runs once per full page load (not on in-store client
  // navigation), and that is intended: visits are counted per person per day,
  // so repeat loads by the same person that day add nothing.
  // Every store asks first (GR-cookies: "With your OK, we also count
  // visits"): one consent, from either banner (lib/visit-consent.ts).
  if (countingAllowed((await headers()).get("cookie"))) await recordStoreView(store.id);
  // A cancelled plan that has run out puts the store on hold (it is never
  // deleted); record that so the dashboard and the CRM show it too.
  const ended = store.status === "open" && planEnded(store.subscription);
  if (ended) await holdEndedPlans(store.id);
  // A plan charge unpaid 10 days after its first failed try does the same.
  const unpaid = store.status === "open" && !!store.subscription && chargeOverdue(store.subscription) && (await holdUnpaidPlans(store.id)) > 0;
  const open = !ended && !unpaid && storefrontShows(store);
  const products = open ? await activeProducts(store.id) : [];
  const categories = storeCategories(products)
    .filter((c) => c.value !== "all")
    .map((c) => c.label);
  // On the store's home page the hero photo is the largest thing a phone
  // draws first. The page under this layout streams in after the loading
  // skeleton, so without this the browser only finds the photo late; the
  // preload puts it in the first <head> with the same srcset the hero uses.
  // A Grocery store without its own photo draws none (GA-home), so nothing to preload.
  const heroPhoto = !isShelfKind(store.kind) || !!safeImageSrc(store.heroImageUrl);
  if (open && heroPhoto && isStoreHome(slug, (await headers()).get("x-kgosi-path"))) {
    const hero = heroPreload(safeImageSrc(store.heroImageUrl) ?? SHOP_HERO_IMAGE);
    preload(hero.href, hero.options);
  }
  // A Grocery store (step 6): the aisle bar under the header and the search
  // panel's products (GA-home, GA-search).
  const grocery = open && isGroceryKind(store.kind);
  // A Categories store on the Grocery template (step 16, HD-home): the
  // category bar, its menu and footer.
  const look = open ? shelfLook(store.kind) : null;
  const aisles = grocery || look ? await storeAisles(store.id) : [];
  // PH-home's menu leads to its own category ("Charging"), the others' to the first.
  const firstCategory = (look?.firstCategory ? aisles.find((a) => a.name === look.firstCategory) : null) ?? aisles[0] ?? null;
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
    town: store.town,
    ...(grocery
      ? {
          // GR-drawer: each bag line shows its sub-aisle, else its aisle, under the name.
          groceryBag: {
            kickers: Object.fromEntries(products.map((p) => [p.id, groceryItem(p, aisles).groupName])),
            freeFromCents: store.freeDeliveryFromCents,
          },
          categoryBar: {
            kind: store.kind,
            allHref: aislesHref(store.slug),
            items: aisles.filter((a) => a.showInBar).map((a) => ({ label: a.name, href: aisleHref(store.slug, a.id) })),
          },
          grocery: {
            searchItems: products.map((p) => {
              const item = groceryItem(p, aisles);
              return { id: item.id, name: item.name, group: item.group, groupName: item.groupName, kicker: item.kicker, price: item.price, image: item.image, href: productHref(store.slug, item.slug) };
            }),
            popularSearches: store.isDemo ? DEMO_POPULAR_SEARCHES : [],
          },
        }
      : {}),
    ...(look
      ? {
          categoryBar: {
            kind: store.kind,
            allHref: aislesHref(store.slug, "categories"),
            items: aisles.filter((a) => a.showInBar).map((a) => ({ label: a.name, href: aisleHref(store.slug, a.id, null, "categories") })),
          },
          shelf: {
            first: firstCategory ? { label: firstCategory.name, href: aisleHref(store.slug, firstCategory.id, null, "categories") } : null,
            special: look.special ? { menu: look.special.menu, footer: look.special.footer, href: `/${store.slug}/${look.special.path}` } : null,
          },
        }
      : {}),
  };
  // GR-onhold: a Grocery store on hold shows only its name and the break
  // page; it is never deleted, and opens again as drawn when it pays.
  if (!open && (isGroceryKind(store.kind) || isCategoryShelfKind(store.kind))) return <GroceryOnHold name={store.name} style={shell.brand && "--bg-page" in shell.brand ? { ...shell.brand, background: "var(--bg-page)" } : shell.brand} year={new Date().getFullYear()} />;
  return (
    <StoreCartProvider slug={store.slug} products={products} deliveryCents={store.deliveryCents} freeDeliveryFromCents={store.freeDeliveryFromCents}
      bigItemFeeCents={isCategoryShelfKind(store.kind) ? (store.bigItemFeeCents ?? null) : null}>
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
