// Prints, for each page the speed check measured, what its largest
// contentful paint was and where the time went (server, waiting to start,
// downloading, drawing), plus what blocked the first draw. The full reports
// are uploaded as an artifact; this puts the answer in the job log.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = process.argv[2] ?? "lighthouse-report";
let files = [];
try {
  files = readdirSync(dir).filter((f) => f.endsWith(".json") && f !== "manifest.json");
} catch {
  console.log(`No reports in ${dir}`);
  process.exit(0);
}
const ms = (v) => (typeof v === "number" ? `${Math.round(v)} ms` : "?");
for (const f of files.sort()) {
  const r = JSON.parse(readFileSync(join(dir, f), "utf8"));
  const a = r.audits ?? {};
  const lcp = a["largest-contentful-paint"]?.numericValue;
  console.log(`\n${r.finalDisplayedUrl ?? r.finalUrl}  LCP ${ms(lcp)}  FCP ${ms(a["first-contentful-paint"]?.numericValue)}  TTFB ${ms(a["server-response-time"]?.numericValue)}`);
  for (const item of a["largest-contentful-paint-element"]?.details?.items ?? []) {
    for (const row of item.items ?? []) {
      if (row.node) console.log(`  element: ${row.node.nodeLabel ?? ""} | ${row.node.snippet ?? ""}`.slice(0, 300));
      if (row.phase) console.log(`  ${row.phase}: ${ms(row.timing)}`);
    }
  }
  for (const it of (a["render-blocking-resources"]?.details?.items ?? []).slice(0, 5)) {
    console.log(`  blocking: ${it.url} ${ms(it.wastedMs)}`);
  }
  // Main-thread time: total blocking time, and the scripts that cost most.
  console.log(`  TBT ${ms(a["total-blocking-time"]?.numericValue)}  main thread ${ms(a["mainthread-work-breakdown"]?.numericValue)}`);
  for (const it of (a["bootup-time"]?.details?.items ?? []).slice(0, 5)) {
    console.log(`    script ${ms(it.total)} (run ${ms(it.scripting)}) ${String(it.url).replace(/^https?:\/\/[^/]+/, "").slice(0, 90)}`);
  }
  for (const it of (a["long-tasks"]?.details?.items ?? []).slice(0, 8)) {
    console.log(`    long task ${ms(it.duration)} at ${ms(it.startTime)} ${String(it.url ?? "").replace(/^https?:\/\/[^/]+/, "").slice(0, 90)}`);
  }
  // What the page fetched before it first drew anything, biggest first.
  const fcp = a["first-contentful-paint"]?.numericValue ?? 0;
  const reqs = a["network-requests"]?.details?.items ?? [];
  const t0 = Math.min(...reqs.map((q) => q.networkRequestTime ?? q.startTime ?? 0));
  const early = reqs.filter((q) => (q.networkRequestTime ?? q.startTime ?? 0) - t0 < fcp);
  const kb = (b) => `${Math.round((b ?? 0) / 1024)} KB`;
  console.log(`  before first paint: ${early.length} requests, ${kb(early.reduce((n, q) => n + (q.transferSize ?? 0), 0))}; page total ${kb(reqs.reduce((n, q) => n + (q.transferSize ?? 0), 0))}`);
  for (const q of [...early].sort((x, y) => (y.transferSize ?? 0) - (x.transferSize ?? 0)).slice(0, 8)) {
    const start = (q.networkRequestTime ?? q.startTime ?? 0) - t0;
    const end = (q.networkEndTime ?? q.endTime ?? 0) - t0;
    console.log(`    ${kb(q.transferSize)} ${q.resourceType ?? ""} ${Math.round(start)}-${Math.round(end)} ms ${q.priority ?? ""} ${String(q.url).replace(/^https?:\/\/[^/]+/, "").slice(0, 90)}`);
  }
  // What arrived after the first paint, in order, so a late long task can be
  // matched with the download that came just before it (a prefetch, a chunk,
  // a picture).
  const late = reqs
    .filter((q) => (q.networkRequestTime ?? q.startTime ?? 0) - t0 >= fcp)
    .sort((x, y) => (x.networkEndTime ?? x.endTime ?? 0) - (y.networkEndTime ?? y.endTime ?? 0));
  if (late.length > 0) console.log(`  after first paint: ${late.length} requests, ${kb(late.reduce((n, q) => n + (q.transferSize ?? 0), 0))}`);
  for (const q of late.slice(0, 14)) {
    const start = (q.networkRequestTime ?? q.startTime ?? 0) - t0;
    const end = (q.networkEndTime ?? q.endTime ?? 0) - t0;
    console.log(`    ${kb(q.transferSize)} ${q.resourceType ?? ""} ${Math.round(start)}-${Math.round(end)} ms ${String(q.url).replace(/^https?:\/\/[^/]+/, "").slice(0, 90)}`);
  }
  // Where the main thread's time went by kind (script, style and layout, ...).
  const groups = (a["mainthread-work-breakdown"]?.details?.items ?? []).slice(0, 5);
  if (groups.length > 0) console.log(`  main thread by kind: ${groups.map((g) => `${g.groupLabel ?? g.group} ${ms(g.duration)}`).join(", ")}`);
  // Lighthouse 12 moved these into "insight" audits; print what they hold.
  for (const id of ["lcp-breakdown-insight", "lcp-phases-insight", "render-blocking-insight", "lcp-discovery-insight", "font-display-insight"]) {
    const d = a[id]?.details;
    if (!d) continue;
    console.log(`  ${id}: ${a[id].displayValue ?? ""}`);
    const walk = (x, depth) => {
      if (!x || depth > 3) return;
      for (const it of (x.items ?? []).slice(0, 8)) {
        if (it.items || it.type) walk(it, depth + 1);
        else console.log(`    ${JSON.stringify(it).slice(0, 220)}`);
      }
    };
    walk(d, 0);
  }
}
