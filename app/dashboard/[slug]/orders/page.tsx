// /dashboard/<slug>/orders: the store's orders, newest first.
import type { Metadata } from "next";
import { AppShell, ui } from "@/components/platform/AppShell";
import { formatDay } from "@/lib/billing";
import { formatRand } from "@/lib/plans";
import { requireStoreAccess } from "@/lib/platform";
import { storeNav } from "@/lib/dashboard/nav";
import { listOrders, orderBadge } from "@/lib/dashboard/orders";
import { badgeClass } from "../../_components/ui";

export const metadata: Metadata = { title: "Orders · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function OrdersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { viewer, role, store } = await requireStoreAccess(slug, undefined, `/dashboard/${slug}/orders`);
  const orders = await listOrders(store.id);

  return (
    <AppShell area={store.name} nav={storeNav(store.slug, role)} who={viewer.email}>
      <div className={ui.stack}>
        <h1 className={ui.h1}>Orders</h1>
        <p className={ui.muted}>Shoppers pay you directly through PayFast. Mark an order fulfilled once you&apos;ve sent it.</p>
        {orders.length === 0 ? (
          <section className={ui.card}>
            <p>No orders yet. Share your store link from the overview page to get your first one.</p>
          </section>
        ) : (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">Order</th>
                  <th scope="col">Date</th>
                  <th scope="col">Name</th>
                  <th scope="col">Total</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => {
                  const b = orderBadge(o.status);
                  return (
                    <tr key={o.id}>
                      <td>
                        <a className={ui.mono} href={`/dashboard/${store.slug}/orders/${encodeURIComponent(o.reference)}`}>
                          {o.reference}
                        </a>
                      </td>
                      <td>{formatDay(o.createdAt)}</td>
                      <td>{o.name}</td>
                      <td>{formatRand(o.totalCents)}</td>
                      <td>
                        <span className={badgeClass(b.tone)}>{b.label}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}
