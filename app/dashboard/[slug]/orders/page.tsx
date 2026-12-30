// /dashboard/<slug>/orders: the store's orders, newest first (CRM redesign
// canvas: OwnerOrders on a computer; FE-none and FE-none-p with no orders
// yet). Owner and staff, as before; Export CSV is the owner's only.
//
// No scripts: the range, the table view and the filters are links
// (?range=7d|30d|12m, ?view=table, ?show=send|sent|waiting|cancelled).
// Drawn: the 30-day bar chart and the five filters. Not drawn, built plain
// on the same pattern: 7 days and 12 months, the table view, a filter with no
// orders, and the page on a phone once there are orders.
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { PageHead, ownerStyles as o } from "@/components/owner/OwnerPage";
import { SMIcon } from "@/components/ui/SMIcon";
import { requireStoreAccess } from "@/lib/platform";
import { formatRand } from "@/lib/plans";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { shortName } from "@/lib/dashboard/alerts";
import { shortDay, providerName } from "@/lib/dashboard/order-documents";
import {
  BOX,
  FILTER_LABEL,
  ORDER_FILTERS,
  RANGE_LABEL,
  buckets,
  chartAria,
  chartOrders,
  countWords,
  drawBars,
  filterCounts,
  filterOf,
  orderList,
  orderRangeOf,
  orderTag,
  orderViewOf,
  rangeKick,
  salesWords,
  type OrderFilter,
  type OrderRange,
} from "@/lib/dashboard/order-list";
import { TagChip } from "./TagChip";
import styles from "./Orders.module.css";

export const metadata: Metadata = { title: "Orders · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

type Search = { range?: string | string[]; view?: string | string[]; show?: string | string[] };

export default async function OrdersPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams?: Promise<Search> }) {
  const { slug } = await params;
  const sp = (await searchParams) ?? {};
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner", "staff"], `/dashboard/${slug}/orders`);
  const owner = role === "owner";
  const person = { name: viewer.name || viewer.email, role: owner ? ownerRole(store.subscription?.plan) : "Staff" };
  const frame = storeFrame(store, person, `/dashboard/${store.slug}/orders`, "Orders", { role, newAlerts: owner ? await newAlertCount(store) : 0 });
  const base = `/dashboard/${store.slug}/orders`;
  const counts = await filterCounts(store.id);

  if (counts.all === 0) {
    return (
      <AppFrame {...frame}>
        <PageHead kick="Your store" title="Orders" />
        <section className={styles.empty} aria-labelledby="none-h">
          <SMIcon name="receipt_long" size={48} color="#A8874A" />
          <h2 id="none-h" className={styles.h2}>
            No orders yet
          </h2>
          <p className={styles.waitLine}>When a shopper pays, the order shows here and we email you. Sharing your store is the quickest way to get the first one.</p>
          <div className={styles.row}>
            <a className={`${o.btn} ${o.btnMain}`} href={`/dashboard/${store.slug}/share`}>
              <SMIcon name="share" />
              Share your store
            </a>
            <a className={`${o.btn} ${o.btnQuiet}`} href={`/${store.slug}`}>
              View your store
            </a>
          </div>
        </section>
      </AppFrame>
    );
  }

  const filter = filterOf(sp.show);
  const range = orderRangeOf(sp.range);
  const view = orderViewOf(sp.view);
  const now = new Date();
  const [orders, paidOrders] = await Promise.all([orderList(store.id, filter), chartOrders(store.id, now)]);
  const points = buckets(paidOrders, range, now);
  const drawing = drawBars(points, range);
  const total = points.reduce((s, p) => s + p.count, 0);
  const sales = points.reduce((s, p) => s + p.cents, 0);
  const link = (next: { range?: OrderRange; view?: "table" | null; show?: OrderFilter }) => {
    const q = new URLSearchParams();
    const r = next.range ?? range;
    const v = next.view === undefined ? (view === "table" ? "table" : null) : next.view;
    const f = next.show ?? filter;
    if (r !== "30d") q.set("range", r);
    if (v) q.set("view", v);
    if (f !== "all") q.set("show", f);
    const s = q.toString();
    return s ? `${base}?${s}` : base;
  };

  return (
    <AppFrame {...frame}>
      <PageHead
        kick="Your store · Orders"
        title="Orders"
        lead="Send paid orders, and see what shoppers bought."
        actions={
          owner ? (
            <a className={`${o.btn} ${o.btnQuiet}`} href={`${base}/export`} download>
              <SMIcon name="download" />
              Export CSV
            </a>
          ) : null
        }
      />
      <section className={styles.chart} aria-labelledby="chart-h">
        <div className={styles.chartHead}>
          <div className={styles.chartText}>
            <span id="chart-h" className={styles.chartKick}>
              {rangeKick(range)}
            </span>
            <div className={styles.chartFig}>
              <span className={styles.chartCount}>{countWords(total)}</span>
              <span className={styles.chartSales}>{salesWords(sales)}</span>
            </div>
          </div>
          <div className={styles.chartTools}>
            <div role="group" aria-label="Time range" className={styles.ranges}>
              {(["7d", "30d", "12m"] as const).map((r) => (
                <a key={r} href={link({ range: r })} aria-current={r === range ? "true" : undefined} className={`${styles.range}${r === range ? ` ${styles.rangeOn}` : ""}`}>
                  {RANGE_LABEL[r]}
                </a>
              ))}
            </div>
            <a
              href={link({ view: view === "table" ? null : "table" })}
              aria-label={view === "table" ? "Show the figures as a chart" : "Show the figures as a table"}
              aria-current={view === "table" ? "true" : undefined}
              className={`${styles.tableBtn}${view === "table" ? ` ${styles.tableBtnOn}` : ""}`}
            >
              <SMIcon name="table_rows" size={18} />
              Table
            </a>
          </div>
        </div>
        {view === "table" ? (
          <div className={styles.tableCard}>
            <table className={`${styles.t} ${styles.tableRows}`}>
              <thead>
                <tr>
                  <th scope="col">{range === "12m" ? "Month" : "Day"}</th>
                  <th scope="col" className={styles.num}>
                    Orders
                  </th>
                  <th scope="col" className={styles.num}>
                    Sales
                  </th>
                </tr>
              </thead>
              <tbody>
                {points.map((p, i) => (
                  <tr key={i}>
                    <td>{p.label}</td>
                    <td className={styles.money}>{p.count}</td>
                    <td className={styles.money}>{formatRand(p.cents)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <svg viewBox={`0 0 ${BOX.width} ${BOX.height}`} width="100%" role="img" aria-label={chartAria(points, range)} className={styles.svg}>
            <g className={styles.grid}>
              {drawing.ticks.map((t) => (
                <line key={t.y} x1={BOX.left} x2={BOX.right} y1={t.y.toFixed(1)} y2={t.y.toFixed(1)} strokeDasharray={t.base ? undefined : "2 4"} />
              ))}
            </g>
            {drawing.ticks.map((t) => (
              <text key={`l${t.y}`} x={32} y={(t.y + 4).toFixed(1)} textAnchor="end" className={styles.axis}>
                {t.label}
              </text>
            ))}
            {drawing.bars.map((b, i) => (
              <g key={i} className={styles.bar}>
                <title>{b.title}</title>
                <path className={styles.barMark} d={b.path} />
                <rect className={styles.hit} x={b.hit.x.toFixed(1)} y={BOX.top} width={b.hit.width.toFixed(1)} height={BOX.base - BOX.top} />
              </g>
            ))}
            {drawing.labels.map((l) => (
              <text key={`x${l.x}`} x={l.x.toFixed(1)} y={BOX.labelY} textAnchor="middle" className={styles.axis}>
                {l.text}
              </text>
            ))}
          </svg>
        )}
      </section>
      <nav aria-label="Show orders" className={styles.filters}>
        {ORDER_FILTERS.map((f) => (
          <a key={f} href={link({ show: f })} aria-current={f === filter ? "true" : undefined} className={`${o.btn} ${styles.filter}${f === filter ? ` ${styles.filterOn}` : ""}`}>
            {FILTER_LABEL[f]} {counts[f]}
          </a>
        ))}
      </nav>
      <section className={styles.tableCard}>
        <table className={styles.t} aria-label="Orders">
          <thead>
            <tr>
              <th scope="col" style={{ width: "14%" }}>
                Order
              </th>
              <th scope="col" style={{ width: "13%" }}>
                Date
              </th>
              <th scope="col" style={{ width: "22%" }}>
                Name
              </th>
              <th scope="col" style={{ width: "12%" }} className={styles.num}>
                Total
              </th>
              <th scope="col" style={{ width: "22%" }}>
                Status
              </th>
              <th scope="col" style={{ width: "17%" }} className={styles.num}>
                Next
              </th>
            </tr>
          </thead>
          <tbody>
            {orders.map((r) => {
              const href = `${base}/${encodeURIComponent(r.reference)}`;
              return (
                <tr key={r.id}>
                  <th scope="row" className={styles.ref}>
                    <a href={href} className={styles.refLink}>
                      {r.reference}
                    </a>
                  </th>
                  <td>{shortDay(r.createdAt)}</td>
                  <td>{shortName(r.name)}</td>
                  <td className={styles.money}>{formatRand(r.totalCents)}</td>
                  <td>
                    <TagChip tag={orderTag(r.status, r.createdAt, now)} />
                  </td>
                  <td>
                    <div className={styles.next}>
                      {r.status === "paid" ? (
                        <a href={href} className={`${o.btn} ${o.btnMain} ${styles.small}`}>
                          Mark sent
                        </a>
                      ) : (
                        <a href={href} className={`${o.btn} ${o.btnQuiet} ${styles.small}`}>
                          View
                        </a>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <p className={styles.note}>Shoppers pay you straight through {providerName(store.paymentProvider)}. Kgosi takes nothing from your sales.</p>
    </AppFrame>
  );
}
