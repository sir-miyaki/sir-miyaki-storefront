// The Kgosi CRM home, CO-overview (1440) and CO-overview-p (390), built from
// the same parts as the owner Overview (Figures.module.css): the page head,
// four key figures, the plan income chart and Needs you today.
import { AppFrame } from "@/components/platform/AppFrame";
import { SMIcon } from "@/components/ui/SMIcon";
import { ownerStyles as o } from "@/components/owner/OwnerPage";
import { VerdictTag } from "@/components/platform/crm/CrmTag";
import { MoneyChart, TileSpark } from "@/components/platform/crm/MoneyChart";
import { change, COMPUTER_BOX, drawChart, drawSpark, PHONE_BOX, type Range, type Series, type View } from "@/lib/dashboard/figures";
import { formatRand } from "@/lib/plans";
import { crmFrame, CRM_LINKS } from "@/lib/crm/frame";
import { crmTodayKick, incomeHeadline, REASON_ICON, type KeyFigure } from "@/lib/crm/overview";
import type { StoreWithHealth } from "@/lib/crm/health-all";
import styles from "@/app/dashboard/[slug]/_overview/Figures.module.css";

const RANGES: { range: Range; label: string }[] = [
  { range: "7d", label: "7 days" },
  { range: "30d", label: "30 days" },
  { range: "12m", label: "12 months" },
];

export function overviewHref(range: Range, view: View): string {
  const q = new URLSearchParams();
  if (range !== "12m") q.set("range", range);
  if (view === "table") q.set("view", "table");
  const s = q.toString();
  return s ? `/crm?${s}` : "/crm";
}

function kickFor(s: Series, now: Date): string {
  if (s.range === "12m") return `Plan income · ${new Intl.DateTimeFormat("en-ZA", { year: "numeric", timeZone: "Africa/Johannesburg" }).format(now)}`;
  return `Plan income · ${s.range === "7d" ? "7 days" : "30 days"}`;
}

function chartLabel(s: Series): string {
  if (s.totalCents === 0) return "No plan income yet";
  const first = s.points[0];
  const last = s.points.at(-1)!;
  const unit = s.range === "12m" ? "month" : "day";
  return `Plan income each ${unit}, from ${formatRand(first.cents)} on ${first.title} to ${formatRand(last.cents)} on ${last.title}`;
}

function Badge({ now, before, vs, phone }: { now: number; before: number; vs: string; phone: boolean }) {
  const c = change(now, before);
  if (!c) return null;
  return (
    <span className={styles.badge}>
      <span className={c.up ? styles.badgeUp : styles.badgeDown}>
        <SMIcon name={c.up ? "arrow_upward" : "arrow_downward"} size={14} />
      </span>
      {phone ? `${c.percent}%` : `${c.percent}% on ${vs}`}
    </span>
  );
}

function Tile({ f, id }: { f: KeyFigure; id: string }) {
  return (
    <div className={styles.tile}>
      <div className={styles.tileHead}>
        <span className={styles.tileKick}>{f.kick}</span>
        <span className={styles.tileIcon}>
          <SMIcon name={f.icon} />
        </span>
      </div>
      <span className={styles.tileValue}>{f.value}</span>
      <span className={styles.tileLine}>
        <span className={styles.deskOnly}>{f.line}</span>
        <span className={styles.phoneOnly}>{f.phoneLine}</span>
      </span>
      {f.spark ? <TileSpark values={f.spark} id={id} label={f.sparkLabel} draw={drawSpark} /> : null}
    </div>
  );
}

function IncomeTable({ s }: { s: Series }) {
  const unit = s.range === "12m" ? "Month" : "Day";
  return (
    <div className={styles.tableWrap}>
      <table className={styles.t}>
        <caption className={styles.caption}>Plan income each {unit.toLowerCase()}</caption>
        <thead>
          <tr>
            <th scope="col">{unit}</th>
            <th scope="col" className={styles.num}>
              Plan income
            </th>
            <th scope="col" className={styles.num}>
              Plan charges
            </th>
          </tr>
        </thead>
        <tbody>
          {[...s.points].reverse().map((p) => (
            <tr key={p.title}>
              <td>{p.title}</td>
              <td className={styles.money}>{formatRand(p.cents)}</td>
              <td className={styles.orders}>{p.orders}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ComputerIncome({ s, view, now }: { s: Series; view: View; now: Date }) {
  const head = incomeHeadline(s);
  return (
    <section className={styles.chart} aria-label="Plan income">
      <div className={styles.chartHead}>
        <div className={styles.chartHeadText}>
          <span className={styles.chartKick}>{kickFor(s, now)}</span>
          <div className={styles.totalRow}>
            <span className={styles.bigTotal}>{formatRand(head.cents)}</span>
            <Badge now={head.cents} before={head.before} vs={head.vs} phone={false} />
          </div>
          <span className={styles.chartLead}>What stores paid Kgosi for their plans each month.</span>
        </div>
        <div className={styles.controls}>
          <div role="group" aria-label="Time range" className={styles.ranges}>
            {RANGES.map((r) => (
              <a key={r.range} href={overviewHref(r.range, view)} aria-current={r.range === s.range ? "true" : undefined} className={r.range === s.range ? `${styles.range} ${styles.rangeOn}` : styles.range}>
                {r.label}
              </a>
            ))}
          </div>
          {view === "table" ? (
            <a href={overviewHref(s.range, "chart")} aria-label="Show the figures as a chart" aria-current="true" className={`${styles.tableBtn} ${styles.tableBtnOn}`}>
              <span className={styles.tableIcon}>
                <SMIcon name="show_chart" size={18} />
              </span>
              Chart
            </a>
          ) : (
            <a href={overviewHref(s.range, "table")} aria-label="Show the figures as a table" className={styles.tableBtn}>
              <span className={styles.tableIcon}>
                <SMIcon name="table_rows" size={18} />
              </span>
              Table
            </a>
          )}
        </div>
      </div>
      {view === "table" ? <IncomeTable s={s} /> : <MoneyChart s={s} d={drawChart(s, COMPUTER_BOX)} id="co-chart" label={chartLabel(s)} empty="No plan income yet. Plan charges show here." />}
    </section>
  );
}

function PhoneIncome({ s, now }: { s: Series; now: Date }) {
  const head = incomeHeadline(s);
  return (
    <section className={styles.chart} aria-label="Plan income">
      <div className={styles.chartTop}>
        <span className={styles.chartKick}>{kickFor(s, now)}</span>
        <Badge now={head.cents} before={head.before} vs={head.vs} phone />
      </div>
      <span className={styles.chartTotal}>{formatRand(head.cents)}</span>
      <MoneyChart s={s} d={drawChart(s, PHONE_BOX, true)} id="co-chart-p" label={chartLabel(s)} empty="No plan income yet" />
    </section>
  );
}

const profileHref = (id: string) => `/crm/stores/${encodeURIComponent(id)}`;
const storeName = (s: StoreWithHealth) => s.store.name || `kgosi.shop/${s.store.slug}`;

function Needs({ rows }: { rows: StoreWithHealth[] }) {
  return (
    <section className={styles.needs} aria-labelledby="needs-h">
      <div className={styles.needsHead}>
        <h2 id="needs-h" className={styles.h2}>
          Needs you today
        </h2>
        <a href={CRM_LINKS.stores} className={styles.allLink}>
          <span className={styles.deskOnly}>All stores</span>
          <span className={styles.phoneOnly}>All</span>
        </a>
      </div>
      <div className={styles.deskOnly}>
        <ul className={styles.list}>
          {rows.length === 0 ? (
            <li className={styles.row}>
              <span className={styles.rowIcon}>
                <SMIcon name="check_circle" size={24} />
              </span>
              <div className={styles.rowText}>
                <span className={styles.rowTitle}>Nothing needs you today</span>
                <span className={styles.rowBody}>Stores at risk or needing attention show up here.</span>
              </div>
            </li>
          ) : (
            rows.map((r) => (
              <li key={r.store.id} className={styles.row}>
                <span className={styles.rowIcon}>
                  <SMIcon name={REASON_ICON[r.health.reasons[0]?.check] ?? "error"} size={24} />
                </span>
                <div className={styles.rowText}>
                  <span className={styles.rowTitle}>{storeName(r)}</span>
                  <span className={styles.rowBody}>{r.health.reasons[0]?.finding}</span>
                </div>
                <VerdictTag verdict={r.health.verdict} />
                <a className={`${o.btn} ${o.btnQuiet}`} href={profileHref(r.store.id)}>
                  Open profile
                </a>
              </li>
            ))
          )}
        </ul>
      </div>
      <div className={styles.phoneOnly}>
        <ul className={styles.list}>
          {rows.length === 0 ? (
            <li className={styles.pclear}>
              <span className={styles.pclearIcon}>
                <SMIcon name="check_circle" />
              </span>
              <span className={styles.pclearText}>
                <span className={styles.rowTitle}>Nothing needs you today</span>
                <span className={styles.prowBody}>Stores at risk or needing attention show up here.</span>
              </span>
            </li>
          ) : (
            rows.map((r) => (
              <li key={r.store.id} className={styles.prow}>
                <div className={styles.prowTop}>
                  <a href={profileHref(r.store.id)} className={styles.prowTitle}>
                    {storeName(r)}
                  </a>
                  <VerdictTag verdict={r.health.verdict} />
                </div>
                <span className={styles.prowBody}>{r.health.reasons[0]?.finding}</span>
              </li>
            ))
          )}
        </ul>
      </div>
    </section>
  );
}

/** How many stores Needs you today lists. */
export const NEEDS_SHOWN = 5;

export function CrmOverview({
  viewer,
  figures,
  income,
  incomePhone,
  needs,
  view,
  newAlerts,
  now,
}: {
  viewer: { name: string; email: string; role: "kgosi_admin" | "member" };
  figures: KeyFigure[];
  income: Series;
  incomePhone: Series;
  needs: StoreWithHealth[];
  view: View;
  newAlerts: number;
  now: Date;
}) {
  return (
    <AppFrame {...crmFrame(viewer, CRM_LINKS.overview, "Overview", { newAlerts })}>
      <div className={styles.head}>
        <div className={styles.headText}>
          <span className={styles.kick}>{crmTodayKick(now)}</span>
          <h1 className={styles.title}>Overview</h1>
          <span className={styles.deskOnly}>
            <p className={styles.lead}>How Kgosi is doing this month, and the stores that need you today.</p>
          </span>
        </div>
        <div className={styles.deskOnly}>
          <div className={styles.actions}>
            <a className={`${o.btn} ${o.btnQuiet}`} href={CRM_LINKS.stores}>
              <SMIcon name="storefront" />
              All stores
            </a>
          </div>
        </div>
      </div>
      <section aria-label="Key figures" className={styles.tiles}>
        {figures.map((f, i) => (
          <Tile key={f.kick} f={f} id={`co-ks${i + 1}`} />
        ))}
      </section>
      <div className={styles.deskOnly}>
        <ComputerIncome s={income} view={view} now={now} />
      </div>
      <div className={styles.phoneOnly}>
        <PhoneIncome s={incomePhone} now={now} />
      </div>
      <Needs rows={needs.slice(0, NEEDS_SHOWN)} />
    </AppFrame>
  );
}
