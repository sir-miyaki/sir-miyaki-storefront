// The Overview with figures, for the owner of a store with paid orders
// (build plan step 3; designs TH-overview, TH-overview-p, TH-overview-beauty
// and -beauty-p, TH-overview-fallback and -fallback-p, TH-overview-7d, -12m and
// -table (computer only), TH-overview-first, -down, -nosales, -allclear and
// -allkinds with their phone versions). Every figure is real (see
// lib/dashboard/figures.ts). No scripts: the range and the table are links
// (?range=7d, ?view=table); the chart's hover dots are CSS.
//
// Left out as the build brief says: the drawings' "SAMPLE DATA" tag, and the
// search box and alerts bell (built by another step).
import type { Store, StoreSubscription } from "@prisma/client";
import { AppFrame } from "@/components/platform/AppFrame";
import { SMIcon } from "@/components/ui/SMIcon";
import { ownerStyles as o } from "@/components/owner/OwnerPage";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import { todayKick } from "@/lib/dashboard/overview";
import { colourWord } from "@/lib/dashboard/look";
import { dashboardColours } from "@/lib/shop/readable";
import { formatRand } from "@/lib/plans";
import {
  COMPUTER_BOX,
  PHONE_BOX,
  PHONE_EMPTY_BOX,
  attentionTile,
  chartLabel,
  drawChart,
  plainChart,
  drawSpark,
  firstMonth,
  formatCount,
  headlineNote,
  needs,
  rangeLabel,
  series,
  tiles as makeTiles,
  type ChartDrawing,
  type FigureInputs,
  type Need,
  type NeedFacts,
  type NeedTag,
  type Range,
  type Series,
  type Tile,
  type View,
} from "@/lib/dashboard/figures";
import styles from "./Figures.module.css";
import { EmailConfirmedNote } from "./EmailConfirmedNote";

type OverviewStore = Store & { subscription: StoreSubscription | null };

const TAGS: Record<NeedTag, { label: string; icon: string; className: string }> = {
  paid: { label: "Paid", icon: "payments", className: styles.tagPaid },
  attention: { label: "Needs attention", icon: "error", className: styles.tagAttention },
  trial: { label: "Trial", icon: "hourglass_top", className: styles.tagTrial },
  waiting: { label: "Waiting for payment", icon: "schedule", className: styles.tagWaiting },
  low: { label: "Low stock", icon: "error", className: styles.tagAttention },
};

function NeedTagChip({ tag }: { tag: NeedTag }) {
  const t = TAGS[tag];
  return (
    <span className={`${styles.tag} ${t.className}`}>
      <SMIcon name={t.icon} size={14} />
      {t.label}
    </span>
  );
}

function Spark({ tile, id }: { tile: Tile; id: string }) {
  if (!tile.spark) return null;
  const s = drawSpark(tile.spark);
  return (
    <div className={styles.spark}>
      <svg viewBox="0 0 200 40" width="200" height="40" role="img" aria-label={tile.sparkLabel} className={styles.sparkSvg}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className={styles.stopTop} />
            <stop offset="1" className={styles.stopEnd} />
          </linearGradient>
        </defs>
        <path d={s.area} fill={`url(#${id})`} />
        <path d={s.line} className={styles.sparkLine} />
        <circle cx={s.end.x.toFixed(1)} cy={s.end.y.toFixed(1)} r="3" className={styles.sparkEnd} />
      </svg>
    </div>
  );
}

function TileCard({ tile, id, href }: { tile: Tile; id: string; href?: string }) {
  const kick = (
    <>
      <span className={styles.deskOnly}>{tile.kick}</span>
      <span className={styles.phoneOnly}>{tile.phoneKick}</span>
    </>
  );
  return (
    <div className={styles.tile}>
      <div className={styles.tileHead}>
        <span className={styles.tileKick}>
          {/* Store visits opens its page (FO-visits), drawn as a plain link in the label's own look. */}
          {href ? (
            <a href={href} className={styles.tileKickLink}>
              {kick}
            </a>
          ) : (
            kick
          )}
        </span>
        <span className={styles.tileIcon}>
          <SMIcon name={tile.icon} />
        </span>
      </div>
      <span className={styles.tileValue}>{tile.value}</span>
      <span className={styles.tileLine}>
        <span className={styles.deskOnly}>{tile.line}</span>
        <span className={styles.phoneOnly}>{tile.phoneLine}</span>
      </span>
      <Spark tile={tile} id={id} />
    </div>
  );
}

function ChartSvg({ s, d, id, phone, plain }: { s: Series; d: ChartDrawing; id: string; phone: boolean; plain: boolean }) {
  const b = d.box;
  const empty = s.totalCents === 0;
  const mid = (b.left + b.right) / 2;
  return (
    <svg viewBox={`0 0 ${b.width} ${b.height}`} width="100%" role="img" aria-label={chartLabel(s, phone)} className={styles.chartSvg}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className={styles.stopTopChart} />
          <stop offset="1" className={styles.stopEnd} />
        </linearGradient>
      </defs>
      {d.ticks.map((t) => (
        <g key={t.label}>
          <line x1={b.left} x2={b.right} y1={t.y.toFixed(1)} y2={t.y.toFixed(1)} className={t.base ? styles.gridBase : styles.grid} />
          <text x={b.labelX} y={(t.y + 4).toFixed(1)} textAnchor="end" fontSize={b.font} className={styles.axis}>
            {t.label}
          </text>
        </g>
      ))}
      <path d={d.area} fill={`url(#${id})`} />
      <path d={d.line} className={styles.line} />
      <circle cx={d.last.x.toFixed(1)} cy={d.last.y.toFixed(1)} r="5" className={styles.endDot} />
      {d.last.label ? (
        <text x={(d.last.x - 10).toFixed(1)} y={(d.last.y - 12).toFixed(1)} textAnchor="end" className={styles.endLabel}>
          {d.last.label}
        </text>
      ) : null}
      {empty || (plain && phone)
        ? null
        : plain
          ? d.dots.map((p, i) => (
              <g key={p.title}>
                <title>{p.title}</title>
                <rect x={d.hit[i].x.toFixed(1)} y={b.top} width={d.hit[i].width.toFixed(1)} height={b.base - b.top} fill="transparent" />
              </g>
            ))
          : d.dots.map((p, i) => (
            <g key={p.title} className={styles.pt}>
              <title>{p.title}</title>
              <line x1={p.x.toFixed(1)} x2={p.x.toFixed(1)} y1={b.top} y2={b.base} className={styles.guide} />
              <circle cx={p.x.toFixed(1)} cy={p.y.toFixed(1)} r="5" className={styles.dot} />
              <rect x={d.hit[i].x.toFixed(1)} y={b.top} width={d.hit[i].width.toFixed(1)} height={b.base - b.top} className={styles.hit} />
            </g>
          ))}
      {d.xLabels.map((l) => (
        <text key={l.text} x={l.x.toFixed(1)} y={b.axisY} textAnchor={l.anchor} fontSize={b.font} className={styles.axis}>
          {l.text}
        </text>
      ))}
      {empty ? (
        <text x={mid.toFixed(1)} y={((b.top + b.base) / 2).toFixed(1)} textAnchor="middle" className={styles.emptyText}>
          {phone ? `No sales in the ${rangeLabel(s.range)}` : `No sales in the ${rangeLabel(s.range)}. Paid orders show here.`}
        </text>
      ) : null}
    </svg>
  );
}

function Badge({ up, children }: { up: boolean; children: React.ReactNode }) {
  return (
    <span className={styles.badge}>
      <span className={up ? styles.badgeUp : styles.badgeDown}>
        <SMIcon name={up ? "arrow_upward" : "arrow_downward"} size={14} />
      </span>
      {children}
    </span>
  );
}

const RANGES: { range: Range; label: string }[] = [
  { range: "7d", label: "7 days" },
  { range: "30d", label: "30 days" },
  { range: "12m", label: "12 months" },
];

function hrefFor(base: string, range: Range, view: View): string {
  const q = new URLSearchParams();
  if (range !== "30d") q.set("range", range);
  if (view === "table") q.set("view", "table");
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

function ComputerChart({ s, input, base, view }: { s: Series; input: FigureInputs; base: string; view: View }) {
  const note = headlineNote(s, input);
  const plain = plainChart(s, input);
  const unit = s.range === "12m" ? "Month" : "Day";
  return (
    <section className={styles.chart} aria-label="Sales">
      <div className={styles.chartHead}>
        <div className={styles.chartHeadText}>
          <span className={styles.chartKick}>Sales · {rangeLabel(s.range)}</span>
          <div className={styles.totalRow}>
            <span className={styles.bigTotal}>{formatRand(s.totalCents)}</span>
            {note?.kind === "change" ? <Badge up={note.change.up}>{note.text}</Badge> : null}
            {note?.kind === "text" ? <span className={styles.totalNote}>{note.text}</span> : null}
          </div>
          <span className={styles.chartLead}>Paid orders in your store. You keep all of it.</span>
        </div>
        <div className={styles.controls}>
          <div role="group" aria-label="Time range" className={styles.ranges}>
            {RANGES.map((r) => (
              <a key={r.range} href={hrefFor(base, r.range, view)} aria-current={r.range === s.range ? "true" : undefined} className={r.range === s.range ? `${styles.range} ${styles.rangeOn}` : styles.range}>
                {r.label}
              </a>
            ))}
          </div>
          {view === "table" ? (
            <a href={hrefFor(base, s.range, "chart")} aria-label="Show the figures as a chart" aria-current="true" className={`${styles.tableBtn} ${styles.tableBtnOn}`}>
              <span className={styles.tableIcon}>
                <SMIcon name="show_chart" size={18} />
              </span>
              Chart
            </a>
          ) : (
            <a href={hrefFor(base, s.range, "table")} aria-label="Show the figures as a table" className={styles.tableBtn}>
              <span className={styles.tableIcon}>
                <SMIcon name="table_rows" size={18} />
              </span>
              Table
            </a>
          )}
        </div>
      </div>
      {view === "table" ? (
        <div className={styles.tableWrap}>
          <table className={styles.t}>
            <caption className={styles.caption}>Sales each {unit.toLowerCase()} for the {rangeLabel(s.range)}</caption>
            <thead>
              <tr>
                <th scope="col">{unit}</th>
                <th scope="col" className={styles.num}>
                  Sales
                </th>
                <th scope="col" className={styles.num}>
                  Paid orders
                </th>
              </tr>
            </thead>
            <tbody>
              {[...s.points].reverse().map((p) => (
                <tr key={p.title}>
                  <td>{p.title}</td>
                  <td className={styles.money}>{formatRand(p.cents)}</td>
                  <td className={styles.orders}>{formatCount(p.orders)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <ChartSvg s={s} d={drawChart(s, COMPUTER_BOX, false, plain)} id="ov-chart" phone={false} plain={plain} />
      )}
    </section>
  );
}

function PhoneChart({ s, input }: { s: Series; input: FigureInputs }) {
  const note = headlineNote(s, input);
  const empty = s.totalCents === 0;
  const plain = plainChart(s, input);
  return (
    <section className={styles.chart} aria-label="Sales">
      <div className={styles.chartTop}>
        <span className={styles.chartKick}>Sales · 30 days</span>
        {note?.kind === "change" ? <Badge up={note.change.up}>{note.change.percent}%</Badge> : null}
        {note?.kind === "text" && note.phone ? <span className={styles.phoneNote}>{note.phone}</span> : null}
      </div>
      <span className={styles.chartTotal}>{formatRand(s.totalCents)}</span>
      <ChartSvg s={s} d={drawChart(s, empty || plain ? PHONE_EMPTY_BOX : PHONE_BOX, true, plain)} id="ov-chart-p" phone plain={plain} />
    </section>
  );
}

function Needs({ rows, base }: { rows: Need[]; base: string }) {
  return (
    <section className={styles.needs} aria-labelledby="needs-h">
      <div className={styles.needsHead}>
        <h2 id="needs-h" className={styles.h2}>
          Needs you today
        </h2>
        <a href={`${base}/orders`} className={styles.allLink}>
          <span className={styles.deskOnly}>All orders</span>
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
                <span className={styles.rowBody}>New orders and anything else to do show up here.</span>
              </div>
            </li>
          ) : (
            rows.map((r) => (
              <li key={`${r.kind}-${r.title}`} className={styles.row}>
                <span className={styles.rowIcon}>
                  <SMIcon name={r.icon} size={24} />
                </span>
                <div className={styles.rowText}>
                  <span className={styles.rowTitle}>{r.title}</span>
                  <span className={styles.rowBody}>{r.body}</span>
                </div>
                <NeedTagChip tag={r.tag} />
                <a className={`${o.btn} ${o.btnQuiet}`} href={r.href}>
                  {r.action}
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
                <span className={styles.prowBody}>New orders and anything else to do show up here.</span>
              </span>
            </li>
          ) : (
            rows.map((r) => (
              <li key={`${r.kind}-${r.title}`} className={styles.prow}>
                <div className={styles.prowTop}>
                  <a href={r.href} className={styles.prowTitle}>
                    {r.title}
                  </a>
                  <NeedTagChip tag={r.tag} />
                </div>
                <span className={styles.prowBody}>{r.phoneBody}</span>
              </li>
            ))
          )}
        </ul>
      </div>
    </section>
  );
}

export function FiguresOverview({
  viewer,
  store,
  inputs,
  facts,
  range,
  view,
  newAlerts,
  emailConfirmed = false,
}: {
  viewer: { name: string; email: string };
  store: OverviewStore;
  inputs: FigureInputs;
  facts: NeedFacts;
  range: Range;
  view: View;
  newAlerts: number;
  /** TH-overview-email-confirmed: the confirm link just landed here. */
  emailConfirmed?: boolean;
}) {
  const base = `/dashboard/${store.slug}`;
  const t = makeTiles(inputs);
  const rows = needs(facts);
  const attention = attentionTile(rows);
  const colours = dashboardColours(store);
  const kick = `${todayKick(inputs.now)}${firstMonth(inputs) ? " · first month" : ""}`;
  const frame = { ...storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, base, "Overview", { role: "owner", newAlerts }), sampleData: false };
  return (
    <AppFrame {...frame}>
      <div className={styles.head}>
        <div className={styles.headText}>
          <span className={styles.kick}>
            <span className={styles.deskOnly}>{kick}</span>
            <span className={styles.phoneOnly}>{todayKick(inputs.now)}</span>
          </span>
          <h1 className={styles.title}>Overview</h1>
          {colours.adjusted ? (
            <div role="status" className={styles.note}>
              <span className={styles.noteIcon}>
                <SMIcon name="palette" />
              </span>
              <span>
                Your {colourWord(colours.main)} is too light for text, so your dashboard uses a darker shade of it. Your store keeps your exact {colourWord(colours.main)}.{" "}
                <a href={`${base}/settings/look`} className={styles.noteLink}>
                  See Look settings
                </a>
              </span>
            </div>
          ) : null}
          <span className={styles.deskOnly}>
            <p className={styles.lead}>How {store.name} is doing, and what needs you today.</p>
          </span>
        </div>
        <div className={styles.deskOnly}>
          <div className={styles.actions}>
            <a className={`${o.btn} ${o.btnMain}`} href={`${base}/products/new`}>
              <SMIcon name="add" />
              Add product
            </a>
          </div>
        </div>
      </div>
      {emailConfirmed ? (
        <EmailConfirmedNote email={viewer.email} />
      ) : null}
      <section aria-label="Key figures" className={styles.tiles}>
        <TileCard tile={t.sales} id="ov-ks1" />
        <TileCard tile={t.orders} id="ov-ks2" />
        <TileCard tile={t.visits} id="ov-ks3" href={`${base}/visits`} />
        <TileCard tile={attention} id="ov-ks4" />
      </section>
      <div className={styles.deskOnly}>
        <ComputerChart s={series(inputs, range)} input={inputs} base={base} view={view} />
      </div>
      <div className={styles.phoneOnly}>
        <PhoneChart s={series(inputs, "30d")} input={inputs} />
      </div>
      <Needs rows={rows} base={base} />
    </AppFrame>
  );
}
