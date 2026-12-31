// /crm/stores: every store on Kgosi (Stores). Kgosi staff only (a plain 404
// for anyone else). The health chips and the Plan picker are links and a GET
// form, so the page works without scripts.
//
// Not built (listed in the step 18 report): Import, the Tag picker and the
// row checkboxes with their bar (Add tag, Email owners, Export), which need
// tags and bulk steps that no step-18 screen draws.
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { SMIcon } from "@/components/ui/SMIcon";
import { CrmHead, crmStyles as c } from "@/components/platform/crm/CrmPage";
import { CrmTag, VerdictTag } from "@/components/platform/crm/CrmTag";
import { AutoSubmitSelect } from "@/components/platform/crm/AutoSubmit";
import { requireAdmin } from "@/lib/platform";
import { crmFrame, CRM_LINKS } from "@/lib/crm/frame";
import { storesWithHealth, type StoreWithHealth } from "@/lib/crm/health-all";
import { crmNewAlerts, profileHref } from "@/lib/crm/alerts";
import { formatRand } from "@/lib/plans";
import {
  HEALTH_CHIPS,
  healthTag,
  lastPaidLabel,
  monthly,
  ownerName,
  parseStoreTable,
  PLAN_OPTIONS,
  planName,
  rowSpark,
  shortDay,
  storeTable,
  storeTableHref,
  weeklyOrders,
} from "@/lib/crm/store-table";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Stores · Kgosi CRM", robots: { index: false, follow: false } };

function HealthCell({ s }: { s: StoreWithHealth }) {
  const tag = healthTag(s);
  if (tag === "hold") return <CrmTag tone="hold" icon="pause_circle">On hold</CrmTag>;
  if (tag === "trial") return <CrmTag tone="trial" icon="hourglass_top">Trial</CrmTag>;
  return <VerdictTag verdict={s.health.verdict} />;
}

function Spark({ values, risk, id, label }: { values: number[]; risk: boolean; id: string; label: string }) {
  const d = rowSpark(values);
  return (
    <svg viewBox="0 0 96 28" width="96" height="28" role="img" aria-label={label} className={c.rowSpark}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className={risk ? c.sparkTopRisk : c.sparkTopOk} />
          <stop offset="1" className={risk ? c.sparkEndRisk : c.sparkEndOk} />
        </linearGradient>
      </defs>
      <path d={d.area} fill={`url(#${id})`} />
      <path d={d.line} className={risk ? c.sparkLineRisk : c.sparkLineOk} />
      <circle cx={d.end.x.toFixed(1)} cy={d.end.y.toFixed(1)} r="3" className={risk ? c.dotRisk : c.dotOk} />
    </svg>
  );
}

const storeName = (s: StoreWithHealth) => s.store.name || `kgosi.shop/${s.store.slug}`;

export default async function CrmStores({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const viewer = await requireAdmin("/crm/stores");
  const params = parseStoreTable(await searchParams);
  const now = new Date();
  const stores = await storesWithHealth(now);
  const table = storeTable(stores, params);
  const [weeks, newAlerts] = await Promise.all([weeklyOrders(table.rows.map((r) => r.store.id), now), crmNewAlerts(stores, now)]);
  const shown = { ...params, page: table.page };

  return (
    <AppFrame {...crmFrame(viewer, CRM_LINKS.stores, "Stores", { newAlerts })}>
      <CrmHead
        kick="Kgosi CRM · Stores"
        title="Stores"
        lead="Every store on Kgosi, with its plan, health and last paid order."
        actions={
          <>
            <a className={c.btn} href={CRM_LINKS.export}>
              <SMIcon name="download" />
              Export CSV
            </a>
            <a className={`${c.btn} ${c.btnMain}`} href={CRM_LINKS.newStore}>
              <SMIcon name="add_business" />
              New store
            </a>
          </>
        }
      />
      <div className={c.filterBar}>
        <div role="group" aria-label="Filter by health" className={c.chips}>
          {HEALTH_CHIPS.map((chip) => {
            const on = chip.id === params.show;
            return (
              <a key={chip.id} href={storeTableHref(shown, { show: chip.id, page: 1 })} aria-current={on ? "true" : undefined} className={on ? `${c.hchip} ${c.hchipOn}` : c.hchip}>
                {chip.label}
                <span className={c.hcount}>{table.counts[chip.id]}</span>
              </a>
            );
          })}
        </div>
        <form method="get" action={CRM_LINKS.stores} className={c.pickForm}>
          {params.show !== "all" ? <input type="hidden" name="show" value={params.show} /> : null}
          <label className={c.pick}>
            Plan
            <AutoSubmitSelect name="plan" value={params.plan} className={c.select}>
              <option value="">All plans</option>
              {PLAN_OPTIONS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </AutoSubmitSelect>
          </label>
          <noscript>
            <button type="submit" className={c.btn}>
              Show
            </button>
          </noscript>
        </form>
      </div>
      <section className={c.tableCard}>
        <table className={`${c.t} ${c.storesTable}`}>
          <thead>
            <tr>
              <th scope="col" style={{ width: "25%" }}>Store</th>
              <th scope="col" style={{ width: "11%" }}>Owner</th>
              <th scope="col" style={{ width: "9%" }}>Plan</th>
              <th scope="col" style={{ width: "14%" }}>Health</th>
              <th scope="col" style={{ width: "11%" }}>Orders, 8 weeks</th>
              <th scope="col" style={{ width: "10%", textAlign: "right" }}>Monthly</th>
              <th scope="col" style={{ width: "11%" }}>Last paid order</th>
              <th scope="col" style={{ width: "9%" }}>Joined</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.length === 0 ? (
              <tr>
                <td colSpan={8} className={c.emptyCell}>
                  {stores.length === 0 ? "No stores yet." : "No stores match these filters."}
                </td>
              </tr>
            ) : (
              table.rows.map((s, i) => (
                <tr key={s.store.id}>
                  <th scope="row" className={c.rowHead}>
                    <div className={c.storeCell}>
                      <div aria-hidden="true" className={c.initial}>
                        {(Array.from(storeName(s).replace(/^Kgosi demo: /, ""))[0] ?? "").toUpperCase()}
                      </div>
                      <div className={c.storeText}>
                        <a href={profileHref(s.store.id)} className={c.storeLink}>
                          {storeName(s)}
                        </a>
                        <span className={c.address}>kgosi.shop/{s.store.slug}</span>
                      </div>
                    </div>
                  </th>
                  <td>{ownerName(s)}</td>
                  <td>{planName(s)}</td>
                  <td>
                    <HealthCell s={s} />
                  </td>
                  <td>
                    <Spark values={weeks.get(s.store.id) ?? [0, 0, 0, 0, 0, 0, 0, 0]} risk={s.health.verdict === "At risk"} id={`ks${i + 1}`} label={`${storeName(s)}: paid orders each week for 8 weeks`} />
                  </td>
                  <td className={c.money}>{formatRand(monthly(s))}</td>
                  <td>{lastPaidLabel(s.lastPaidOrderAt, now)}</td>
                  <td>{shortDay(s.store.createdAt)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
      <nav aria-label="Pages" className={c.pager}>
        <span>
          {table.total === 0 ? "No stores" : `Showing ${table.from} to ${table.to} of ${table.total} ${table.total === 1 ? "store" : "stores"}`}
        </span>
        {table.pages > 1 ? (
          <div className={c.pagerLinks}>
            {table.page > 1 ? (
              <a className={c.btn} href={storeTableHref(shown, { page: table.page - 1 })} aria-label="Previous page">
                <SMIcon name="chevron_left" />
              </a>
            ) : null}
            {Array.from({ length: table.pages }, (_, n) => n + 1).map((n) =>
              n === table.page ? (
                <a key={n} href={storeTableHref(shown, { page: n })} aria-current="page" className={`${c.btn} ${c.pageOn}`}>
                  {n}
                </a>
              ) : (
                <a key={n} className={c.btn} href={storeTableHref(shown, { page: n })}>
                  {n}
                </a>
              ),
            )}
            {table.page < table.pages ? (
              <a className={c.btn} href={storeTableHref(shown, { page: table.page + 1 })} aria-label="Next page">
                <SMIcon name="chevron_right" />
              </a>
            ) : null}
          </div>
        ) : null}
      </nav>
    </AppFrame>
  );
}
