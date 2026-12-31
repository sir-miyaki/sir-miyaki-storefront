// /crm/payments: the Kgosi CRM's payments and plans (Billing.dc.html). Kgosi
// staff only (a plain 404 for anyone else). What Kgosi collected this month
// and each month before it, the failed plan charges, the refunds and credits
// recorded in the CRM, the add-ons and the plans. Nothing here moves money.
//
// Stand-ins for states the drawing doesn't show (listed in the step 18
// report): no failed charges, refunds or credits listed when there are some,
// a refund or credit total's line when it isn't R0, and the figures shown as
// a table (?view=table).
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { SMIcon } from "@/components/ui/SMIcon";
import { CrmHead, crmStyles as c } from "@/components/platform/crm/CrmPage";
import { requireAdmin } from "@/lib/platform";
import { crmFrame, CRM_LINKS } from "@/lib/crm/frame";
import { storesWithHealth } from "@/lib/crm/health-all";
import { crmNewAlerts, profileHref } from "@/lib/crm/alerts";
import { loadBilling } from "@/lib/crm/billing-page";
import { ADD_ONS, billingHref, drawBillingBars, parseBillingRange, planIncludes, PLANS, shortDay, yearLine, type BarChart, type MonthBucket } from "@/lib/crm/billing-words";
import { formatRand } from "@/lib/plans";
import b from "./billing.module.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Payments · Kgosi CRM", robots: { index: false, follow: false } };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function Bars({ chart, label, fail }: { chart: BarChart; label: string; fail: boolean }) {
  return (
    <svg viewBox={`0 0 ${chart.width} 240`} width="100%" role="img" aria-label={label} className={b.svg}>
      {chart.ticks.map((t) => (
        <g key={t.y}>
          <line x1={40} x2={chart.width - 8} y1={t.y.toFixed(1)} y2={t.y.toFixed(1)} className={t.base ? b.base : b.grid} />
          <text x={32} y={(t.y + 4).toFixed(1)} textAnchor="end" className={b.axis}>
            {t.label}
          </text>
        </g>
      ))}
      {chart.bars.map((bar) => (
        <g key={bar.title} className={b.barG}>
          <title>{bar.title}</title>
          <path d={bar.d} className={fail ? b.barFail : b.barOk} />
          <rect x={bar.hitX.toFixed(1)} y={16} width={bar.slot.toFixed(1)} height={194} className={b.hit} />
        </g>
      ))}
      {chart.bars.map((bar) => (
        <text key={`x-${bar.title}`} x={bar.mid.toFixed(1)} y={232} textAnchor="middle" className={b.axis}>
          {bar.label}
        </text>
      ))}
      {chart.last ? (
        <text x={chart.last.x.toFixed(1)} y={chart.last.y.toFixed(1)} textAnchor="middle" className={b.endLabel}>
          {chart.last.text}
        </text>
      ) : null}
    </svg>
  );
}

function Figures({ months, money, label }: { months: MonthBucket[]; money: boolean; label: string }) {
  return (
    <table className={b.figures} aria-label={label}>
      <tbody>
        {months.map((m) => (
          <tr key={m.key}>
            <th scope="row">{m.long}</th>
            <td>{money ? formatRand(m.value) : m.value}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export default async function CrmPayments({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireAdmin(CRM_LINKS.payments);
  const sp = await searchParams;
  const range = parseBillingRange(sp.range);
  const table = (Array.isArray(sp.view) ? sp.view[0] : sp.view) === "table";
  const now = new Date();
  const stores = await storesWithHealth(now);
  const [d, newAlerts] = await Promise.all([loadBilling(range, now), crmNewAlerts(stores, now)]);
  const first = d.collected[0];
  const last = d.collected.at(-1)!;
  const lastFailed = d.failedMonths.at(-1)!;
  const refunds = d.credits.filter((x) => x.kind === "refund").length;
  const credits = d.credits.length - refunds;

  return (
    <AppFrame {...crmFrame(viewer, CRM_LINKS.payments, "Payments", { newAlerts })}>
      <div className={b.page}>
        <CrmHead
          kick="Kgosi CRM · Payments"
          title="Payments and plans"
          lead="What Kgosi has collected this month, what failed, and what each plan includes."
          actions={
            <a className={c.btn} href={`${CRM_LINKS.payments}/export`}>
              <SMIcon name="download" />
              Export CSV
            </a>
          }
        />

        <section aria-label="This month" className={b.tiles}>
          <div className={b.tile}>
            <span className={b.kick}>Collected in {d.monthName}</span>
            <span className={b.tileValue}>{formatRand(d.collectedCents)}</span>
            <span className={b.tileNote}>From {plural(d.chargeCount, "plan charge", "plan charges")}</span>
          </div>
          <div className={b.tile}>
            <span className={b.kick}>Failed charges</span>
            <span className={b.tileValue}>{d.failed.length}</span>
            <span className={b.tileNote}>{formatRand(d.failedCents)} to try again</span>
          </div>
          <div className={b.tile}>
            <span className={b.kick}>Refunds</span>
            <span className={b.tileValue}>{formatRand(d.refundsCents)}</span>
            <span className={b.tileNote}>{refunds === 0 ? "None this month" : `${plural(refunds, "refund", "refunds")} this month`}</span>
          </div>
          <div className={b.tile}>
            <span className={b.kick}>Credits given</span>
            <span className={b.tileValue}>{formatRand(d.creditsCents)}</span>
            <span className={b.tileNote}>{credits === 0 ? "None this month" : `${plural(credits, "credit", "credits")} this month`}</span>
          </div>
        </section>

        <div className={b.row}>
          <section className={`${b.card} ${b.wide}`}>
            <div className={b.chartTop}>
              <div className={b.chartText}>
                <span className={b.kick}>Collected each month</span>
                <span className={b.chartSub}>
                  Plan charges that went through, {first.long} to {last.long}
                </span>
              </div>
              <div className={b.chartBtns}>
                <div role="group" aria-label="Time range" className={c.ranges}>
                  <a href={billingHref("6m", table)} aria-current={range === "6m" ? "true" : undefined} className={range === "6m" ? `${c.range} ${c.rangeOn}` : c.range}>
                    6 months
                  </a>
                  <a href={billingHref("12m", table)} aria-current={range === "12m" ? "true" : undefined} className={range === "12m" ? `${c.range} ${c.rangeOn}` : c.range}>
                    12 months
                  </a>
                </div>
                <a
                  href={billingHref(range, !table)}
                  aria-label={table ? "Show the figures as a chart" : "Show the figures as a table"}
                  className={table ? `${b.tableBtn} ${b.tableBtnOn}` : b.tableBtn}
                >
                  <SMIcon name="table_rows" size={18} />
                  Table
                </a>
              </div>
            </div>
            {table ? (
              <Figures months={d.collected} money label="Money collected each month" />
            ) : (
              <Bars
                chart={drawBillingBars(d.collected, 620, true)}
                fail={false}
                label={`Money collected each month, from ${formatRand(first.value)} in ${first.long} to ${formatRand(last.value)} in ${last.long}`}
              />
            )}
          </section>
          <section className={`${b.card} ${b.narrow}`}>
            <div className={b.chartText}>
              <span className={b.kick}>Failed charges each month</span>
              <span className={b.chartSub}>Charges that needed another try</span>
            </div>
            {table ? (
              <Figures months={d.failedMonths} money={false} label="Failed plan charges each month" />
            ) : (
              <Bars chart={drawBillingBars(d.failedMonths, 400, false)} fail label={`Failed plan charges each month, ${lastFailed.value} in ${lastFailed.long}`} />
            )}
          </section>
        </div>

        <section className={b.panel}>
          <div className={b.panelHead}>
            <h2 className={b.h2}>Failed charges</h2>
            <span className={b.note}>If the last try fails, the store goes on hold. It is never deleted.</span>
          </div>
          <div className={b.scroll}>
            <table className={`${c.t} ${b.failTable}`}>
              <thead>
                <tr>
                  <th scope="col" className={b.w24}>
                    Store
                  </th>
                  <th scope="col" className={b.w10}>
                    Plan
                  </th>
                  <th scope="col" className={`${b.w10} ${b.right}`}>
                    Amount
                  </th>
                  <th scope="col" className={b.w11}>
                    Failed on
                  </th>
                  <th scope="col" className={b.w10}>
                    Tries so far
                  </th>
                  <th scope="col" className={b.w11}>
                    Next try
                  </th>
                  <th scope="col" className={`${b.w24} ${b.right}`}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {d.failed.length === 0 ? (
                  <tr>
                    <td colSpan={7} className={b.emptyCell}>
                      No failed charges.
                    </td>
                  </tr>
                ) : (
                  d.failed.map((f) => (
                    <tr key={f.storeId}>
                      <th scope="row" className={b.storeHead}>
                        <a href={profileHref(f.storeId)} className={b.storeLink}>
                          {f.storeName}
                        </a>
                      </th>
                      <td>{f.plan}</td>
                      <td className={b.money}>{formatRand(f.amountCents)}</td>
                      <td>{shortDay(f.failedOn)}</td>
                      <td>{f.tries}</td>
                      <td>{shortDay(f.nextTry)}</td>
                      <td>
                        <div className={b.rowBtns}>
                          <a href={`${profileHref(f.storeId)}?dialog=email`} className={b.smallBtn}>
                            Email owner
                          </a>
                          <a href={profileHref(f.storeId)} className={`${b.smallBtn} ${b.smallMain}`}>
                            Open
                          </a>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <div className={b.row}>
          <section className={`${b.card} ${b.half}`}>
            <h2 className={b.h2}>Refunds and credits</h2>
            {d.credits.length === 0 ? (
              <div className={b.emptyBox}>
                <SMIcon name="receipt_long" size={36} color="#A8874A" />
                <span className={b.emptyTitle}>Nothing refunded this month</span>
                <span className={b.emptyText}>Refunds and credits you give from a client profile show here, with who gave them and why.</span>
              </div>
            ) : (
              <ul className={b.addons}>
                {d.credits.map((x) => (
                  <li key={x.id} className={b.addon}>
                    <span>
                      <a href={profileHref(x.storeId)} className={b.storeLink}>
                        {x.storeName}
                      </a>
                      {` · ${x.kind === "refund" ? "Refund" : "Credit"} by ${x.byName}, ${shortDay(x.createdAt)}`}
                      {x.reason ? ` · ${x.reason}` : ""}
                    </span>
                    <span className={b.addonPrice}>{formatRand(x.amountCents)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className={`${b.card} ${b.half} ${b.cardTight}`}>
            <h2 className={`${b.h2} ${b.addonsHead}`}>Add-ons</h2>
            <ul className={b.addons}>
              {ADD_ONS.map((a) => (
                <li key={a.name} className={b.addon}>
                  <span>{a.name}</span>
                  <span className={b.addonPrice}>{a.price}</span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <section aria-label="Plans" className={b.plans}>
          <h2 className={b.h2}>Plans</h2>
          <div className={b.planRow}>
            {PLANS.map((p) => (
              <article key={p.id} className={p.open ? b.plan : `${b.plan} ${b.planSoon}`}>
                <div className={b.planTop}>
                  <h3 className={b.h3}>{p.name}</h3>
                  {p.open ? <span className={b.planTag}>{plural(d.planCounts[p.id] ?? 0, "store", "stores")}</span> : <span className={`${b.planTag} ${b.planTagSoon}`}>Coming soon</span>}
                </div>
                <div className={b.price}>
                  <span className={b.priceValue}>{formatRand(p.priceCents)}</span>
                  <span className={b.per}>a month</span>
                </div>
                <span className={b.per}>{yearLine(p.priceCents)}</span>
                <p className={b.includes}>{planIncludes(p.id)}</p>
              </article>
            ))}
          </div>
        </section>
      </div>
    </AppFrame>
  );
}
