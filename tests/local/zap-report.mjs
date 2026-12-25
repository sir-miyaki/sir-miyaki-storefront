// Judges a ZAP JSON report from the local attack scan (local-scan.yml).
//
//   node tests/local/zap-report.mjs <report.json> <rules.tsv> [accepted.tsv]
//
// Writes a plain table of the findings to the run's summary page and exits 1
// on any medium or high finding whose rule isn't switched off (IGNORE) in the
// rules file, or accepted by its alert reference (such as 10055-4) in the
// optional accepted file, one "reference<TAB>reason" a line. Low and
// informational findings are reported only. Reads files only: it never makes
// a request.
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const TITLE = "ZAP attack scan on a local build";
const RISK = ["Info", "Low", "Medium", "High"];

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
  console.error("Usage: node tests/local/zap-report.mjs <report.json> <rules.tsv>");
  process.exit(2);
}

const ignored = new Set(
  (existsSync(rulesFile) ? readFileSync(rulesFile, "utf8") : "")
    .split("\n")
    .map((l) => l.split("\t"))
    .filter((p) => p[1] === "IGNORE")
    .map((p) => p[0].trim()),
);

// Single findings of a rule accepted on purpose, by alert reference.
const accepted = new Map(
  (acceptedFile && existsSync(acceptedFile) ? readFileSync(acceptedFile, "utf8") : "")
    .split("\n")
    .filter((l) => l.trim() && !l.startsWith("#"))
    .map((l) => l.split("\t"))
    .map((p) => [p[0].trim(), (p[1] ?? "").trim()]),
);

const data = existsSync(file) ? readJson(file) : null;
if (!data) {
  summary([{ area: "ZAP", tried: "Full attack scan", outcome: "error", note: "no report was made" }], "The scan made no report.");
  process.exit(1);
}

const rows = [];
let failing = 0;
for (const site of data.site || []) {
  for (const a of site.alerts || []) {
    const level = Number(a.riskcode);
    // Confidence 0 means a tester marked it a false positive.
    if (!(level >= 1) || String(a.confidence) === "0") continue;
    const ref = String(a.alertRef ?? a.pluginid);
    const skip = ignored.has(String(a.pluginid));
    const why = accepted.get(ref);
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
