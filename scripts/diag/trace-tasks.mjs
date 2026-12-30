// TEMPORARY diagnostic (fix/pdp-tbt): summarise the long tasks in a Lighthouse trace.
import { readFileSync } from "node:fs";
const trace = JSON.parse(readFileSync(process.argv[2], "utf8"));
const ev = trace.traceEvents ?? trace;
const main = ev.find((e) => e.name === "TracingStartedInBrowser")?.args?.data?.frames?.[0]?.processId;
const pid = ev.find((e) => e.name === "thread_name" && e.args?.name === "CrRendererMain" && (!main || e.pid === main))?.pid
  ?? ev.find((e) => e.name === "thread_name" && e.args?.name === "CrRendererMain")?.pid;
const tid = ev.find((e) => e.name === "thread_name" && e.args?.name === "CrRendererMain" && e.pid === pid)?.tid;
const nav = ev.find((e) => e.name === "navigationStart" && e.pid === pid)?.ts ?? 0;
const mainEv = ev.filter((e) => e.pid === pid && e.tid === tid);
const tasks = mainEv.filter((e) => e.name === "RunTask" && e.dur > 50000).sort((a, b) => b.dur - a.dur).slice(0, 4);
// CPU profile samples
const nodes = new Map();
let samples = [];
for (const e of ev) {
  if (e.pid !== pid) continue;
  if (e.name === "ProfileChunk") {
    const d = e.args?.data?.cpuProfile;
    for (const n of d?.nodes ?? []) nodes.set(n.id, n);
    const deltas = e.args.data.timeDeltas ?? [];
    let t = samples.length ? samples[samples.length - 1].t : null;
    (d?.samples ?? []).forEach((id, i) => {
      t = (t ?? (ev.find((x) => x.name === "Profile" && x.pid === pid)?.args?.data?.startTime ?? 0)) + (deltas[i] ?? 0);
      samples.push({ id, t });
    });
  }
}
for (const n of nodes.values()) if (n.parent != null && nodes.get(n.parent)) { const p = nodes.get(n.parent); (p.kids ??= []).push(n.id); }
const parentOf = new Map([...nodes.values()].filter((n) => n.parent != null).map((n) => [n.id, n.parent]));
for (const t of tasks) {
  const s = t.ts, e = t.ts + t.dur;
  console.log(`\nLONG TASK ${(t.dur / 1000).toFixed(0)} ms at ${((s - nav) / 1000).toFixed(0)} ms`);
  const kids = mainEv.filter((x) => x.ts >= s && x.ts < e && x.dur > 3000 && x.name !== "RunTask");
  for (const k of kids.slice(0, 25)) {
    const d = k.args?.data ?? {};
    console.log(`  ${k.name} ${(k.dur / 1000).toFixed(1)} ms ${d.type ?? ""} ${d.functionName ?? ""} ${String(d.url ?? "").replace(/^https?:\/\/[^/]+/, "")}${d.lineNumber != null ? ":" + d.lineNumber + ":" + d.columnNumber : ""}`.slice(0, 220));
  }
  const self = new Map(), incl = new Map();
  const inT = samples.filter((x) => x.t >= s && x.t < e);
  for (let i = 0; i < inT.length; i++) {
    const dt = (inT[i + 1]?.t ?? inT[i].t) - inT[i].t;
    const n = nodes.get(inT[i].id);
    if (!n) continue;
    const key = (c) => `${c.functionName || "(anon)"} ${String(c.url).replace(/^https?:\/\/[^/]+/, "").slice(-50)}:${c.lineNumber}:${c.columnNumber}`;
    self.set(key(n.callFrame), (self.get(key(n.callFrame)) ?? 0) + dt);
    const seen = new Set();
    for (let id = n.id; id != null; id = parentOf.get(id)) {
      const k = key(nodes.get(id).callFrame);
      if (seen.has(k)) continue;
      seen.add(k);
      incl.set(k, (incl.get(k) ?? 0) + dt);
    }
  }
  const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
  console.log("  self:");
  for (const [k, v] of top(self, 15)) console.log(`    ${(v / 1000).toFixed(1)} ms ${k}`);
  console.log("  inclusive:");
  for (const [k, v] of top(incl, 30)) console.log(`    ${(v / 1000).toFixed(1)} ms ${k}`);
}
