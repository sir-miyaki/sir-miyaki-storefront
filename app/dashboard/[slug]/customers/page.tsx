// /dashboard/<slug>/customers: Customers (build plan step 14; CRM redesign
// canvas OS-customers, OS-customers-none, OS-customers-loading, phone and
// computer). The owner's alone: a shopper's details are shown to no one else,
// so staff get "not found", as on other owner-only pages. The frame draws at
// once; the list follows, with OS-customers-loading in its place meanwhile.
// On a phone it sits under the More tab, as drawn.
import type { Metadata } from "next";
import { Suspense } from "react";
import { AppFrame } from "@/components/platform/AppFrame";
import { requireStoreAccess } from "@/lib/platform";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { CUSTOMER_WORDS as W, customerCells, storeCustomers } from "@/lib/dashboard/customers";
import { CustomersLoading, Empty, Head, ShareButton, styles } from "./ui";

export const metadata: Metadata = { title: "Customers · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

async function CustomersList({ store }: { store: { id: string; slug: string; isDemo: boolean } }) {
  const rows = await storeCustomers(store);
  if (rows.length === 0) {
    // OS-customers-none.
    return (
      <>
        <Head title={W.title} />
        <Empty id="no-customers" icon="group" title={W.noneTitle} lead={W.noneLead}>
          <ShareButton href={`/dashboard/${store.slug}/share`} />
        </Empty>
      </>
    );
  }
  const name = (r: (typeof rows)[number]) => (r.href ? <a href={r.href}>{r.name}</a> : r.name);
  return (
    <>
      <Head title={W.title} lead={W.lead} />
      <ul className={styles.list} aria-label={W.title}>
        {rows.map((r) => {
          const c = customerCells(r);
          return (
            <li key={r.key} className={styles.item}>
              <div className={styles.itemName}>{name(r)}</div>
              <div className={styles.pair}>
                <span>Orders</span>
                <span className={styles.pairValue}>{c.orders}</span>
              </div>
              <div className={styles.pair}>
                <span>Spent</span>
                <span className={styles.pairValue}>{c.spent}</span>
              </div>
              <div className={styles.pair}>
                <span>Last order</span>
                <span className={styles.pairValue}>{c.last}</span>
              </div>
            </li>
          );
        })}
      </ul>
      <section className={`${styles.card} ${styles.tableWrap}`}>
        <div className={styles.scroll}>
          <table className={styles.t}>
            <thead>
              <tr>
                <th scope="col">Customer</th>
                <th scope="col" className={styles.num}>
                  Orders
                </th>
                <th scope="col" className={styles.num}>
                  Spent
                </th>
                <th scope="col">Last order</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const c = customerCells(r);
                return (
                  <tr key={r.key}>
                    <td>{name(r)}</td>
                    <td className={styles.num}>{c.orders}</td>
                    <td className={styles.num}>{c.spent}</td>
                    <td>{c.last}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <p className={styles.note}>{store.isDemo ? W.sampleNote : W.note}</p>
    </>
  );
}

export default async function CustomersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const page = `/dashboard/${slug}/customers`;
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], page);
  const frame = storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, `/dashboard/${store.slug}/customers`, "Customers", {
    role,
    newAlerts: await newAlertCount(store),
  });
  return (
    <AppFrame {...frame} phoneCurrent={`/dashboard/${store.slug}/more`}>
      <Suspense fallback={<CustomersLoading />}>
        <CustomersList store={store} />
      </Suspense>
    </AppFrame>
  );
}
