// /dashboard/<slug>/orders/<reference>: one order of this store.
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppShell, ui } from "@/components/platform/AppShell";
import { formatDay } from "@/lib/billing";
import { formatRand } from "@/lib/plans";
import { requireStoreAccess } from "@/lib/platform";
import { storeNav } from "@/lib/dashboard/nav";
import { getOrder, orderBadge } from "@/lib/dashboard/orders";
import { fulfilOrderAction } from "../../../actions";
import { badgeClass } from "../../../_components/ui";
import { ActionForm } from "@/components/platform/serverForm";

export const metadata: Metadata = { title: "Order · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function OrderPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; ref: string }>;
  searchParams: Promise<{ fulfilled?: string; fulfil?: string }>;
}) {
  const { slug, ref } = await params;
  const sp = await searchParams;
  const { viewer, role, store } = await requireStoreAccess(slug, undefined, `/dashboard/${slug}/orders/${encodeURIComponent(ref)}`);
  const order = await getOrder(store.id, ref);
  if (!order) notFound();
  const b = orderBadge(order.status);
  const fulfil = fulfilOrderAction.bind(null, store.slug, order.reference);

  return (
    <AppShell area={store.name} nav={storeNav(store.slug, role)} who={viewer.email}>
      <div className={ui.stack}>
        <p>
          <a href={`/dashboard/${store.slug}/orders`}>Back to orders</a>
        </p>
        <div className={ui.between}>
          <h1 className={`${ui.h1} ${ui.mono}`}>{order.reference}</h1>
          <span className={badgeClass(b.tone)}>{b.label}</span>
        </div>
        {sp.fulfilled ? <p className={`${ui.notice} ${ui.noticeOk}`} role="status">Marked as fulfilled.</p> : null}
        {sp.fulfil === "refused" ? (
          <p className={`${ui.notice} ${ui.noticeDanger}`} role="alert">Only a paid order can be marked fulfilled.</p>
        ) : null}

        <section className={ui.card} aria-labelledby="items-h">
          <h2 id="items-h" className={ui.h2}>
            Items
          </h2>
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <thead>
                <tr>
                  <th scope="col">Item</th>
                  <th scope="col">Qty</th>
                  <th scope="col">Price</th>
                  <th scope="col">Line total</th>
                </tr>
              </thead>
              <tbody>
                {order.lines.map((l) => (
                  <tr key={l.id}>
                    <td>{l.name}</td>
                    <td>{l.qty}</td>
                    <td>{formatRand(l.unitCents)}</td>
                    <td>{formatRand(l.unitCents * l.qty)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <dl className={ui.stack}>
            <div className={ui.between}>
              <dt>Subtotal</dt>
              <dd>{formatRand(order.subtotalCents)}</dd>
            </div>
            <div className={ui.between}>
              <dt>Delivery</dt>
              <dd>{formatRand(order.deliveryCents)}</dd>
            </div>
            <div className={ui.between}>
              <dt>
                <strong>Total</strong>
              </dt>
              <dd>
                <strong>{formatRand(order.totalCents)}</strong>
              </dd>
            </div>
          </dl>
        </section>

        <section className={ui.card} aria-labelledby="cust-h">
          <h2 id="cust-h" className={ui.h2}>
            Customer
          </h2>
          <dl className={ui.stack}>
            <div>
              <dt className={ui.label}>Name</dt>
              <dd>{order.name}</dd>
            </div>
            <div>
              <dt className={ui.label}>Email</dt>
              <dd>{order.email}</dd>
            </div>
            <div>
              <dt className={ui.label}>Phone</dt>
              <dd>{order.phone || "Not given"}</dd>
            </div>
            <div>
              <dt className={ui.label}>Delivery address</dt>
              <dd style={{ whiteSpace: "pre-line" }}>{order.address || "Not given"}</dd>
            </div>
          </dl>
        </section>

        <section className={ui.card} aria-labelledby="pay-h">
          <h2 id="pay-h" className={ui.h2}>
            Payment
          </h2>
          <p>Ordered on {formatDay(order.createdAt)}.</p>
          {order.paidAt ? <p>Paid on {formatDay(order.paidAt)}.</p> : null}
          <p>
            PayFast payment ID: <span className={ui.mono}>{order.payfastPaymentId ?? "None yet"}</span>
          </p>
          {order.status === "paid" ? (
            <ActionForm action={fulfil}>
              <button type="submit" className={`${ui.btn} ${ui.btnPrimary}`}>
                Mark as fulfilled
              </button>
            </ActionForm>
          ) : null}
        </section>
      </div>
    </AppShell>
  );
}
