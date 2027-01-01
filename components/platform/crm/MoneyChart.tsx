// A money-over-time chart in the CRM (CO-overview's plan income, Billing's
// collected and failed charges), drawn like the owner Overview's chart
// (lib/dashboard/figures drawChart) and with its styles.
import type { ChartDrawing, Series } from "@/lib/dashboard/figures";
import styles from "@/app/dashboard/[slug]/_overview/Figures.module.css";

export function MoneyChart({ s, d, id, label, empty, guides = true }: { s: Series; d: ChartDrawing; id: string; label: string; empty: string; guides?: boolean }) {
  const b = d.box;
  const none = s.totalCents === 0;
  return (
    <svg viewBox={`0 0 ${b.width} ${b.height}`} width="100%" role="img" aria-label={label} className={styles.chartSvg}>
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
      {none || !guides
        ? null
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
      {none ? (
        <text x={((b.left + b.right) / 2).toFixed(1)} y={((b.top + b.base) / 2).toFixed(1)} textAnchor="middle" className={styles.emptyText}>
          {empty}
        </text>
      ) : null}
    </svg>
  );
}

/** A tile's 200 by 40 sparkline (CO-overview's key figures). */
export function TileSpark({ values, id, label, draw }: { values: number[]; id: string; label: string; draw: (v: number[]) => { line: string; area: string; end: { x: number; y: number } } }) {
  const s = draw(values);
  return (
    <div className={styles.spark}>
      <svg viewBox="0 0 200 40" width="200" height="40" role="img" aria-label={label} className={styles.sparkSvg}>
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
