// Judges a ZAP JSON report from the local attack scan (local-scan.yml).
//
//   node tests/local/zap-report.mjs <report.json> <rules.tsv> [accepted.tsv]
//
// Writes a plain table of the findings to the run's summary page and exits 1
// on any medium or high finding whose rule isn't switched off (IGNORE) in the
// rules file, or accepted by its alert reference (such as 10055-4) in the
// optional accepted file, one "reference<TAB>reason" a line. Only a medium
// finding can be accepted, only by a full reference (rule-number, such as
// 10055-4) and only with a reason. Low and informational findings are
// reported only. A report that shows no scan of the local build fails too.
// Reads files only: it never makes a request.
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const TITLE = "ZAP attack scan on a local build";
const RISK = ["Info", "Low", "Medium", "High"];
// The address the scan targets; the report must show it was scanned.
const TARGET = "http://127.0.0.1:3100";

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}

function summary(rows, footer) {
  const cell = (s) => String(s).replace(/\|/g, "\\|").replace(/\n/g, " ");
  const lines = [
    `### ${TITLE}`,
    "",
    "| Area | Finding | Outcome | Note |",
    "| --- | --- | --- | --- |",
    ...rows.map((r) => `| ${cell(r.area)} | ${cell(r.tried)} | ${cell(r.outcome)} | ${cell(r.note)} |`),
    "",
    footer,
  ].join("\n");
  console.log(lines);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines}\n`);
}

const [file, rulesFile, acceptedFile] = process.argv.slice(2);
if (!file || !rulesFile) {
  console.error("Usage: node tests/local/zap-report.mjs <report.json> <rules.tsv> [accepted.tsv]");
  process.exit(2);
}

const lines = (f) => readFileSync(f, "utf8").split(/\r?\n/);

const ignored = new Set(
  (existsSync(rulesFile) ? lines(rulesFile) : [])
    .map((l) => l.split("\t"))
    .filter((p) => p[1]?.trim() === "IGNORE")
    .map((p) => p[0].trim()),
);

// Single findings of a rule accepted on purpose, by full alert reference
// (rule-number) and with a reason. A line without both accepts nothing.
if (acceptedFile && !existsSync(acceptedFile)) console.error(`Warning: ${acceptedFile} not found, so no finding is accepted.`);
const accepted = new Map(
  (acceptedFile && existsSync(acceptedFile) ? lines(acceptedFile) : [])
    .filter((l) => l.trim() && !l.startsWith("#"))
    .map((l) => l.split("\t"))
    .map((p) => [p[0].trim(), (p[1] ?? "").trim()])
    .filter(([ref, why]) => /^\d+-\d+$/.test(ref) && why),
);

const data = existsSync(file) ? readJson(file) : null;
if (!data) {
  summary([{ area: "ZAP", tried: "Full attack scan", outcome: "error", note: "no report was made" }], "The scan made no report.");
  process.exit(1);
}
// A report with no scan of the local build means the scan reached nothing.
const sites = Array.isArray(data.site) ? data.site : [];
if (!sites.some((s) => String(s?.["@name"] ?? "").startsWith(TARGET))) {
  summary([{ area: "ZAP", tried: "Full attack scan", outcome: "error", note: "the local build wasn't scanned" }], "The scan reached nothing on the local build.");
  process.exit(1);
}

const rows = [];
let failing = 0;
for (const site of sites) {
  for (const a of site.alerts || []) {
    const level = Number(a.riskcode);
    // Confidence 0 means a tester marked it a false positive.
    if (!(level >= 1) || String(a.confidence) === "0") continue;
    const ref = String(a.alertRef || a.pluginid);
    const skip = ignored.has(String(a.pluginid));
    // Only a medium finding can be accepted; a high one always needs a fix.
    const why = level === 2 ? accepted.get(ref) : undefined;
    const fails = level >= 2 && !skip && why === undefined;
    if (fails) failing++;
    const count = Number(a.count || (a.instances || []).length);
    rows.push({
      area: `${RISK[Math.min(level, 3)]} risk`,
      tried: `${a.alert} (${ref})`,
      outcome: fails ? "OPEN" : why !== undefined ? "accepted" : "skipped",
      note: [
        count ? `${count} place(s)` : "",
        skip ? "rule switched off or accepted in the rules file" : why !== undefined ? `accepted: ${why}` : level < 2 ? "low risk: reported only" : "",
      ].filter(Boolean).join(", "),
    });
  }
}
rows.sort((x, y) => (x.outcome === "OPEN" ? 0 : 1) - (y.outcome === "OPEN" ? 0 : 1));
summary(
  rows.length ? rows : [{ area: "All", tried: "Full attack scan", outcome: "blocked", note: "no findings" }],
  failing ? `${failing} medium or high finding(s) to fix.` : "No medium or high findings.",
);
if (failing) process.exit(1);
