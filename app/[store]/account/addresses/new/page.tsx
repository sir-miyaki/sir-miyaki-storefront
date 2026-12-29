// GR-address-new (canvas 2, 1440 and 390): then GR-address-saved.
import type { Metadata } from "next";
import { AccountShell } from "@/components/storefront/account/AccountShell";
import { AddressForm } from "@/components/storefront/account/AccountPages";
import styles from "@/components/storefront/account/Account.module.css";
import { addressNewPath, addressesPath } from "@/lib/shop/shopper-paths";
import { addAddressAction } from "../../account-actions";
import { accountPage } from "../../account-page";

export const metadata: Metadata = { title: "Add an address", robots: { index: false } };

export default async function AddressNewPage({ params }: { params: Promise<{ store: string }> }) {
  const { store: slug } = await params;
  const page = await accountPage(slug, addressNewPath);
  if (!page) return null;
  const { store, shell } = page;
  return (
    <AccountShell {...shell} current="addresses">
      <div className={styles.head}>
        <h2 className={styles.h2}>Add an address</h2>
      </div>
      <div className={styles.w640}>
        <AddressForm action={addAddressAction.bind(null, store.slug)} cancelHref={addressesPath(store.slug)} />
      </div>
    </AccountShell>
  );
}
