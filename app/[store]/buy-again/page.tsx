// GN-buyagain (canvas 2, 1440 and 390): what the signed-in shopper bought in
// this Grocery store's paid orders. Signed out opens GR-signin and comes back
// here; another kind of store is a 404; a store on hold draws nothing (the
// layout shows its break page).
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AccountShell } from "@/components/storefront/account/AccountShell";
import { BuyAgain } from "@/components/storefront/account/BuyAgain";
import { buyAgainPath } from "@/lib/shop/buy-again";
import { buyAgainFor } from "@/lib/shop/buy-again-data";
import { isGroceryKind } from "@/lib/shop/grocery";
import { shelfLook } from "@/lib/shop/shelf-looks";
import styles from "@/components/storefront/account/BuyAgain.module.css";
import { accountPage } from "../account/account-page";

export const metadata: Metadata = { title: "Buy again", robots: { index: false } };

export default async function BuyAgainPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const page = await accountPage(slug, buyAgainPath);
  if (!page) return null;
  const { store, shopper, shell } = page;
  // Grocery (GN-buyagain) and Pet supplies (step 16, PT-buyagain).
  const own = shelfLook(store.kind)?.buyAgain ?? null;
  if (!isGroceryKind(store.kind) && !own) notFound();
  const view = await buyAgainFor(store.id, shopper.id, !!own);
  return (
    <AccountShell {...shell} current="buyagain" mast={{ kick: "Your account", title: "Buy again" }}>
      {view.items.length > 0 ? (
        <BuyAgain
          slug={store.slug} items={view.items} groups={view.groups} lastOrder={view.lastOrder} lastOrderCents={view.lastOrderCents}
          placeholder={own?.placeholder} reminder={own ? view.reminder : null} lastPlacedAt={own ? view.lastPlacedAt : null}
        />
      ) : (
        // Not drawn: a shopper with no paid orders here yet. A plain line.
        <p className={styles.none}>Nothing to buy again yet. What you order here will show up on this page.</p>
      )}
    </AccountShell>
  );
}
