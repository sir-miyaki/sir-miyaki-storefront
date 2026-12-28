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
