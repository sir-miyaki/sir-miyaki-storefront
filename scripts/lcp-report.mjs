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
  // Every audit about the largest paint, in whatever shape this Lighthouse
  // version gives it: print the element it names and its phases.
  for (const [id, au] of Object.entries(a)) {
    if (!/largest-contentful-paint|lcp/.test(id) || id === "largest-contentful-paint") continue;
    const found = [];
    const seek = (x, depth) => {
      if (!x || typeof x !== "object" || depth > 6) return;
      if (x.node?.snippet || x.node?.nodeLabel) found.push(`element: ${x.node.nodeLabel ?? ""} | ${x.node.snippet ?? ""}`);
      if (x.type === "node" && (x.snippet || x.nodeLabel)) found.push(`element: ${x.nodeLabel ?? ""} | ${x.snippet ?? ""}`);
      if (x.phase || x.subpart) found.push(`${x.phase ?? x.subpart}: ${ms(x.timing ?? x.duration)}`);
      for (const v of Object.values(x)) seek(v, depth + 1);
    };
    seek(au?.details, 0);
    console.log(`  ${id}: ${au?.displayValue ?? ""}${found.length ? "" : ` (no element; details ${au?.details?.type ?? "none"})`}`);
    for (const line of [...new Set(found)].slice(0, 8)) console.log(`    ${line}`.slice(0, 300));
  }
  // Errors the page logged (a hydration error re-renders the page, which can
  // move the largest paint late), and why the element audit is empty.
  for (const it of (a["errors-in-console"]?.details?.items ?? []).slice(0, 5)) {
    console.log(`  console error: ${String(it.description ?? "").slice(0, 200)} ${String(it.sourceLocation?.url ?? it.url ?? "").replace(/^https?:\/\/[^/]+/, "").slice(0, 80)}`);
  }
  const el = a["largest-contentful-paint-element"];
  if (el && !el.details) console.log(`  element audit: ${el.scoreDisplayMode ?? ""} ${String(el.errorMessage ?? el.explanation ?? "").slice(0, 160)}`);
  // A page over the paint budget: print what the screen showed just before
  // and after the largest paint, and at the end, as base64 JPEG lines
  // ("shot <label> <data>") that can be decoded from the job log.
  if (typeof lcp === "number" && lcp > 3000) {
    const thumbs = a["screenshot-thumbnails"]?.details?.items ?? [];
    const before = [...thumbs].reverse().find((t) => t.timing < lcp - 200);
    const after = thumbs.find((t) => t.timing >= lcp);
    for (const [label, t] of [["before", before], ["after", after]]) {
      if (t?.data) console.log(`  shot ${label}-${Math.round(t.timing)}ms ${t.data}`);
    }
    const fin = a["final-screenshot"]?.details?.data;
    if (fin) console.log(`  shot final ${fin}`);
  }
  for (const it of (a["render-blocking-resources"]?.details?.items ?? []).slice(0, 5)) {
    console.log(`  blocking: ${it.url} ${ms(it.wastedMs)}`);
  }
  // Main-thread time: total blocking time, and the scripts that cost most.
  console.log(`  TBT ${ms(a["total-blocking-time"]?.numericValue)}  main thread ${ms(a["mainthread-work-breakdown"]?.numericValue)}`);
  for (const it of (a["bootup-time"]?.details?.items ?? []).slice(0, 5)) {
    console.log(`    script ${ms(it.total)} (run ${ms(it.scripting)}) ${String(it.url).replace(/^https?:\/\/[^/]+/, "").slice(0, 90)}`);
  }
  for (const it of (a["long-tasks"]?.details?.items ?? []).slice(0, 5)) {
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
