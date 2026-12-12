#!/usr/bin/env node
// Kgosi — dependency audit gate for CI.
//
// Runs `npm audit --omit=dev --json` and fails when a package the live app
// ships has a high or critical advisory, unless that advisory is listed in
// .github/audit-allowlist.json with a reason and an expiry date. An expired
// entry fails too, so every exception gets looked at again.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const BLOCKING = new Set(["high", "critical"]);
const allow = JSON.parse(readFileSync(new URL("../.github/audit-allowlist.json", import.meta.url), "utf8"));
const today = new Date().toISOString().slice(0, 10);

// Every exception needs an advisory id, the package, a reason and a real expiry
// date no more than 6 months out, so nothing is waved through for good.
const maxExpiry = new Date(Date.now() + 183 * 864e5).toISOString().slice(0, 10);
for (const a of allow) {
  const ok =
    /^GHSA-[\w-]+$/.test(a?.id ?? "") &&
    typeof a.package === "string" && a.package &&
    typeof a.reason === "string" && a.reason.length >= 20 &&
    /^\d{4}-\d{2}-\d{2}$/.test(a.expires ?? "") && a.expires <= maxExpiry;
  if (!ok) {
    console.error("Invalid allowlist entry (needs id, package, reason and an expires date within 6 months): " + JSON.stringify(a));
    process.exit(2);
  }
}

let raw;
try {
  raw = execFileSync("npm", ["audit", "--omit=dev", "--json"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
} catch (err) {
  raw = err.stdout; // npm audit exits non-zero when it finds anything
}
let report;
try {
  report = JSON.parse(raw);
} catch {
  console.error("npm audit did not return JSON; failing so the check is not skipped silently.\n" + String(raw).slice(0, 2000));
  process.exit(2);
}
if (report.error || typeof report.vulnerabilities !== "object") {
  console.error("npm audit failed: " + JSON.stringify(report.error ?? report).slice(0, 2000));
  process.exit(2);
}

const found = new Map();
for (const [pkg, v] of Object.entries(report.vulnerabilities ?? {})) {
  for (const via of v.via ?? []) {
    if (typeof via !== "object" || !BLOCKING.has(via.severity)) continue;
    const id = String(via.url ?? "").split("/").pop() || `${pkg}:${via.source}`;
    found.set(id, { pkg: via.name ?? pkg, severity: via.severity, title: via.title, url: via.url });
  }
}

const problems = [];
for (const [id, f] of found) {
  const entry = allow.find((a) => a.id === id);
  if (!entry) problems.push(`${f.severity.toUpperCase()} ${f.pkg}: ${f.title} (${f.url})`);
  else if (entry.expires < today) problems.push(`EXPIRED exception ${id} (${f.pkg}) on ${entry.expires}: review it`);
  else console.log(`allowed until ${entry.expires}: ${id} ${f.pkg} — ${entry.reason}`);
}
for (const a of allow) if (!found.has(a.id)) console.log(`note: ${a.id} (${a.package}) no longer reported; remove it from the allowlist`);

if (problems.length) {
  console.error(`\n${problems.length} blocking advisory(ies) in shipped packages:\n- ${problems.join("\n- ")}`);
  process.exit(1);
}
console.log(`\nNo blocking advisories in shipped packages (${found.size} allowed).`);
