// GR-addresses and, with ?added=<id> after Save address, GR-address-saved
// (canvas 2, 1440 and 390). Only the shopper's own addresses in this store.
import type { Metadata } from "next";
import Link from "next/link";
import { SMIcon } from "@/components/ui/SMIcon";
import { AccountShell } from "@/components/storefront/account/AccountShell";
import { AddressChange } from "@/components/storefront/account/AccountPages";
import styles from "@/components/storefront/account/Account.module.css";
import { ACCOUNT_SHOWN } from "@/lib/shop/account-shown";
import { addressLines, listAddresses } from "@/lib/shop/shopper-account";
import { addressNewPath, addressesPath } from "@/lib/shop/shopper-paths";
import { MAX_ADDRESSES } from "@/lib/shop/shopper-words";
import { addressChangeAction } from "../account-actions";
import { accountPage } from "../account-page";

export const metadata: Metadata = { title: "Saved addresses", robots: { index: false } };

export default async function AddressesPage({ params, searchParams }: { params: Promise<{ store: string }>; searchParams: Promise<{ added?: string | string[] }> }) {
  const { store: slug } = await params;
  const page = await accountPage(slug, addressesPath);
  if (!page) return null;
  const { store, shopper, shell } = page;
  const addresses = await listAddresses(shopper);
  const added = (await searchParams).added;
  // Only an id among this shopper's own addresses marks a card "Just added".
  const justAdded = typeof added === "string" ? addresses.find((a) => a.id === added) ?? null : null;
  const change = addressChangeAction.bind(null, store.slug);
  return (
    <AccountShell {...shell} current="addresses">
      {justAdded ? (
        <div role="status" className={styles.saved}>
          <SMIcon name="check_circle" />
          <span>Address saved. You can pick it at checkout.</span>
        </div>
      ) : null}
      <div className={styles.head}>
        <h2 className={styles.h2}>Saved addresses</h2>
        <p className={styles.lede}>Pick one at checkout instead of typing it each time.</p>
      </div>
      {addresses.length ? (
        <div className={styles.cards}>
          {addresses.map((a) => {
            const isNew = a.id === justAdded?.id;
            return (
              <div key={a.id} className={styles.panel}>
                <div className={styles.panelIn}>
                  <div className={styles.cardTop}>
                    <span className={styles.nm}>{a.label}</span>
                    {isNew ? <span className={styles.tagLive}>Just added</span> : a.isDefault ? <span className={styles.tagVolt}>Default</span> : null}
                  </div>
                  <span className={styles.addr}>
                    {addressLines(a).map((l, i) => (
                      <span key={i}>
                        {i ? <br /> : null}
                        {l}
                      </span>
                    ))}
                  </span>
                  {isNew ? null : (
                    <div className={styles.cardLinks}>
                      {ACCOUNT_SHOWN.addressEdit ? (
                        <Link href={`${addressesPath(store.slug)}/${a.id}`} prefetch={false} className={styles.cardLink}>
                          Edit
                        </Link>
                      ) : null}
                      {a.isDefault ? null : <AddressChange action={change} id={a.id} kind="default" />}
                      <AddressChange action={change} id={a.id} kind="remove" />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
      {addresses.length < MAX_ADDRESSES ? (
        <Link href={addressNewPath(store.slug)} prefetch={false} className={`${styles.b} ${styles.out}`}>
          Add an address
          <SMIcon name="add" style={{ fontSize: 16 }} />
        </Link>
      ) : null}
    </AccountShell>
  );
}
