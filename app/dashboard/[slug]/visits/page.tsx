// /dashboard/<slug>/visits: Store visits (build plan step 14; CRM redesign
// canvas FO-visits and FO-visits-none, phone and computer), opened from the
// Overview's Store visits figure and row. The owner's only, from the server
// session. Counting is in lib/visits.ts: only with the visitor's OK, once per
// person per day, no IP address or browser kept.
//
// Not drawn, built plain on the same pattern: no last month to compare with
// (the tag is left out), fewer visits than last month (arrow down), visits
// from other sites ("Other sites"), the first day of a month (one point), and
// a month with no visits or product views yet (the panels without rows).
import type { Metadata } from "next";
import { AppFrame } from "@/components/platform/AppFrame";
import { SMIcon } from "@/components/ui/SMIcon";
import { ownerStyles as o } from "@/components/owner/OwnerPage";
import { requireStoreAccess } from "@/lib/platform";
import { newAlertCount } from "@/lib/dashboard/alerts-seen";
import { ownerRole, storeFrame } from "@/lib/dashboard/frame";
import {
  DESK_BOX,
  PHONE_BOX,
  changeTag,
  chartNumber as n,
  drawVisits,
  visitCount,
  visitsKick,
  visitsPage,
  type Bar,
  type ChartBox,
  type DayCount,
} from "@/lib/dashboard/visits-page";
import { Empty, Head, ShareButton, styles } from "../customers/ui";

export const metadata: Metadata = { title: "Store visits · Kgosi", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const W = {
  title: "Store visits",
  lead: "How many people opened your store, and how they found it.",
  noneTitle: "No visits yet",
  noneLead: "When someone opens your store, it counts here, with where they found you. Sharing your store link is the quickest way to get the first visit.",
  explain: "A visit is one person opening your store. If they come back the next day, that counts again.",
  sources: "Where visits came from",
  shared: "Visits from shared links",
  products: "Most viewed products",
  moreTitle: "Get more visits",
  moreLead: "Most of your visits come from links you share. Send your store or one product to WhatsApp, Instagram or Facebook.",
};

function Chart({ days, box, id, label, className }: { days: DayCount[]; box: ChartBox; id: string; label: string; className: string }) {
  const d = drawVisits(days, box);
  return (
    <svg viewBox={`0 0 ${box.width} ${box.height}`} width="100%" role="img" aria-label={label} className={`${styles.svg} ${className}`}>
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" className={styles.gradTop} />
          <stop offset="1" className={styles.gradEnd} />
        </linearGradient>
      </defs>
      <g className={styles.grid}>
        {d.ticks.map((t) => (
          <line key={t.y} x1={box.left} x2={box.right} y1={n(t.y)} y2={n(t.y)} strokeDasharray={t.base ? undefined : "2 4"} />
        ))}
      </g>
      {d.ticks.map((t) => (
        <text key={`l${t.y}`} x={box.left - 10} y={n(t.y + 4)} textAnchor="end" className={styles.axis}>
          {t.label}
        </text>
      ))}
      <path d={d.area} fill={`url(#${id})`} />
      <path d={d.line} className={styles.curve} />
      <circle cx={n(d.last.x)} cy={n(d.last.y)} r={5} className={styles.endDot} />
      <text x={n(d.last.x - 10)} y={n(d.last.y - 12)} textAnchor="end" className={styles.endLabel}>
        {d.last.label}
      </text>
      {d.points.map((p) => (
        <g key={p.title} className={styles.pt}>
          <title>{p.title}</title>
          <line className={styles.guide} x1={n(p.x)} x2={n(p.x)} y1={box.top} y2={box.base} strokeDasharray="2 3" />
          <circle className={styles.dot} cx={n(p.x)} cy={n(p.y)} r={5} />
          <rect className={styles.hit} x={n(p.x - d.step / 2)} y={box.top} width={n(d.step)} height={box.base - box.top} />
        </g>
      ))}
      {d.labels.map((l) => (
        <text key={l.text} x={n(l.x)} y={box.labelY} textAnchor={l.anchor} className={styles.axis}>
          {l.text}
        </text>
      ))}
    </svg>
  );
}

function Bars({ id, title, rows, sumKick, sum }: { id: string; title: string; rows: Bar[]; sumKick: string; sum: number }) {
  return (
    <section className={`${styles.card} ${styles.bars}`} aria-labelledby={id}>
      <h2 id={id} className={styles.h2}>
        {title}
      </h2>
      {rows.map((r) => (
        <div key={r.key} className={styles.barRow}>
          <div className={styles.barText}>
            <span className={styles.barName}>
              {r.label} <span className={styles.barDetail}>{`· ${r.detail}`}</span>
            </span>
            <span className={styles.barCount}>{visitCount(r.count)}</span>
          </div>
          <div className={styles.track}>
            <div className={styles.fill} style={{ width: `${r.width}%` }} />
          </div>
        </div>
      ))}
      <div className={styles.sum}>
        <div className={styles.sumItem}>
          <span className={styles.sumKick}>{sumKick}</span>
          <span className={styles.sumValue}>{visitCount(sum)}</span>
        </div>
      </div>
    </section>
  );
}

export default async function VisitsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const { viewer, role, store } = await requireStoreAccess(slug, ["owner"], `/dashboard/${slug}/visits`);
  const base = `/dashboard/${store.slug}`;
  const frame = storeFrame(store, { name: viewer.name || viewer.email, role: ownerRole(store.subscription?.plan) }, base, "Overview / Store visits", {
    role,
    newAlerts: await newAlertCount(store),
  });
  const p = await visitsPage(store.id);

  if (!p.any) {
    // FO-visits-none.
    return (
      <AppFrame {...frame}>
        <Head title={W.title} />
        <Empty id="no-visits" icon="visibility" title={W.noneTitle} lead={W.noneLead}>
          <ShareButton href={`${base}/share`} />
          <a className={`${o.btn} ${o.btnQuiet}`} href={`/${store.slug}`}>
            View your store
          </a>
        </Empty>
      </AppFrame>
    );
  }

  const tag = changeTag(p);
  const label = `Store visits each day from 1 to ${p.days.length} ${p.monthName}, ${visitCount(p.total)} in total`;
  return (
    <AppFrame {...frame}>
      <Head title={W.title} lead={W.lead} />
      <section className={`${styles.card} ${styles.figure}`} aria-label={visitsKick(p)}>
        <div className={styles.figureHead}>
          <span className={styles.figureKick}>{visitsKick(p)}</span>
          <span className={styles.big}>{visitCount(p.total)}</span>
          {tag ? (
            <span className={styles.change}>
              {tag.icon === "arrow_upward" ? <SMIcon name="arrow_upward" size={14} style={{ color: "var(--frame-primary)" }} /> : null}
              {tag.icon === "arrow_downward" ? <SMIcon name="arrow_downward" size={14} style={{ color: "var(--frame-primary)" }} /> : null}
              {tag.text}
            </span>
          ) : null}
        </div>
        <span className={styles.explain}>{W.explain}</span>
        <Chart days={p.days} box={PHONE_BOX} id="visits-p" label={label} className={styles.phoneChart} />
        <Chart days={p.days} box={DESK_BOX} id="visits-d" label={label} className={styles.deskChart} />
      </section>
      <div className={styles.pair2}>
        <Bars id="sources-h" title={W.sources} rows={p.sources} sumKick={W.shared} sum={p.shared} />
        <Bars id="products-h" title={W.products} rows={p.products} sumKick={`Product views in ${p.monthName}`} sum={p.productViews} />
      </div>
      <section className={`${styles.card} ${styles.more}`} aria-labelledby="more-h">
        <div className={styles.moreHead}>
          <h2 id="more-h" className={styles.h2}>
            {W.moreTitle}
          </h2>
          <p className={styles.moreLead}>{W.moreLead}</p>
        </div>
        <div className={styles.buttons}>
          <ShareButton href={`${base}/share`} />
        </div>
      </section>
    </AppFrame>
  );
}
