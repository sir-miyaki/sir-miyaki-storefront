// Kgosi — attack checks against STAGING ONLY (Node 22, no packages).
//
// Tries the attacks a stranger would try first and checks each one is
// blocked: password guessing, cross-site sign-in, redirects to other sites,
// fake PayFast payment notices, peeking at admin pages, secret files and
// secrets in the browser code, injection and error leaks, cache poisoning
// and clickjacking. With a test shop owner account (optional secrets
// STAGING_SCAN_EMAIL and STAGING_SCAN_PASSWORD) it also checks the session
// cookie, a forged or reused session, and an owner trying to reach the Kgosi
// CRM or another store's dashboard.
//
// Staging and the live store share one small server, so it stays gentle: at
// least 300 ms between requests, at most 300 requests a run, no redirects
// followed, and it stops if the server starts to struggle. It never targets
// kgosi.shop. It writes nothing but a few failed sign-in counts and the test
// account's own session.
//
// Usage:
//   node tests/staging/attack.mjs                     run the checks
//   node tests/staging/attack.mjs session <dir>       sign the test account in
//                                                     and write ZAP's session
//                                                     files into <dir>
//   node tests/staging/attack.mjs sign-out <dir>      end that session
//   node tests/staging/attack.mjs zap-report <json> <rules.tsv>
//                                                     summarise a ZAP report;
//                                                     fails on medium or high
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const BASE = "https://staging.kgosi.shop";
const GAP_MS = 300;
const MAX_REQUESTS = 300;
const SLOW_MS = 5000;
const DEMO = "kgosi-demo-streetwear";
const ATTACKER = "attacker.example";
const RUN = randomBytes(4).toString("hex");

if ((process.env.TARGET || BASE) !== BASE) {
  console.error(`Refusing to run: only ${BASE} may be tested.`);
  process.exit(2);
}

// Trimmed the same way the deploy trims it before hashing.
const doorSecret = (process.env.STAGING_PASSWORD || "").trim();
const doorUser = process.env.STAGING_USER || "kgosi";
const DOOR = doorSecret ? `Basic ${Buffer.from(`${doorUser}:${doorSecret}`).toString("base64")}` : "";
const scanEmail = (process.env.STAGING_SCAN_EMAIL || "").trim();
const scanSecret = process.env.STAGING_SCAN_PASSWORD || "";

class Stop extends Error {}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let sent = 0;
let last = 0;
let strain = 0;

// One request to staging, never anywhere else, never following a redirect.
async function hit(path, { method = "GET", headers = {}, body, door = true } = {}) {
  if (sent >= MAX_REQUESTS) throw new Stop(`stopped at the ${MAX_REQUESTS}-request cap`);
  const url = new URL(path, BASE);
  if (url.origin !== BASE) throw new Stop(`refused to leave staging (${url.origin})`);
  const wait = last + GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  sent++;
  last = Date.now();
  const h = { "user-agent": "kgosi-staging-attack/1.0", ...headers };
  if (door && DOOR) h.authorization = DOOR;
  const started = Date.now();
  let res;
  try {
    res = await fetch(url, { method, headers: h, body, redirect: "manual", signal: AbortSignal.timeout(20000) });
  } catch (e) {
    if (++strain >= 3) throw new Stop("stopped: staging stopped answering");
    throw new Error(`no answer from ${url.pathname} (${e.name})`);
  }
  const text = await res.text();
  if (Date.now() - started > SLOW_MS || [502, 503, 504].includes(res.status)) {
    if (++strain >= 3) throw new Stop("stopped: staging seemed to struggle");
  }
  return { status: res.status, headers: res.headers, text, cookies: res.headers.getSetCookie() };
}

const json = (t) => {
  try {
    return JSON.parse(t);
  } catch {
    return null;
  }
};

// Signs of a crash report, a database error or a server setting in a page.
const LEAKS = [
  [/PrismaClient|Invalid `prisma\./, "a database error"],
  [/syntax error at or near|duplicate key value violates/i, "a database error"],
  [/node_modules\/|\bat [\w$.<>]+ \(\/app\//, "a crash trace"],
  [/\b(DATABASE_URL|AUTH_SECRET|DATA_ENCRYPTION_KEY|RESEND_API_KEY|PAYFAST_PASSPHRASE|STAGING_PASSWORD)\b/, "a server setting name"],
];
const leak = (t) => LEAKS.find(([re]) => re.test(t))?.[1];

const SECRETS_IN_CODE = [
  [/postgres(?:ql)?:\/\/[^\s"'`]+@/, "a database address"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "a private key"],
  [/\b(?:ghp_|github_pat_)[A-Za-z0-9_]{20,}/, "a GitHub token"],
  [/\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{8,}/, "an email (Resend) key"],
  [/\bAKIA[0-9A-Z]{16}\b/, "a cloud key"],
  [/\b(DATABASE_URL|AUTH_SECRET|DATA_ENCRYPTION_KEY|RESEND_API_KEY|PAYFAST_PASSPHRASE|STAGING_PASSWORD)\b/, "a server setting name"],
];

const results = [];
async function check(area, tried, fn) {
  try {
    const { ok, note = "" } = await fn();
    results.push({ area, tried, outcome: ok === null ? "skipped" : ok ? "blocked" : "OPEN", note });
  } catch (e) {
    if (e instanceof Stop) throw e;
    results.push({ area, tried, outcome: "error", note: e.message });
  }
}

const isClosed = (r) =>
  r.status === 401 || r.status === 403 || r.status === 404 || (r.status >= 300 && r.status < 400 && !/attacker/.test(r.headers.get("location") || ""));

// Better Auth lets one address try to sign in 5 times a minute, so sign-ins
// are spaced out: the account lock is then what stops the guessing.
const SIGN_IN_GAP_MS = 13000;
let lastSignIn = 0;
async function signIn(email, secret, extra = {}, headers = {}) {
  const wait = lastSignIn + SIGN_IN_GAP_MS - Date.now();
  if (wait > 0) await sleep(wait);
  lastSignIn = Date.now();
  return hit("/api/kauth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE, ...headers },
    body: JSON.stringify({ email, password: secret, ...extra }),
  });
}

function sessionFrom(res) {
  const c = res.cookies.find((x) => /session_token=/.test(x));
  if (!c) return null;
  const pair = c.split(";")[0];
  return { raw: c, pair, name: pair.slice(0, pair.indexOf("=")), value: pair.slice(pair.indexOf("=") + 1) };
}

async function suite() {
  if (!DOOR) throw new Stop("STAGING_PASSWORD is not set, so staging can't be reached");

  await check("Staging door", "Open staging without the door login", async () => {
    const r = await hit("/", { door: false });
    return { ok: r.status === 401, note: `answered ${r.status}` };
  });

  await check("Secret files", "Download .env, .git, database dumps and config files", async () => {
    const paths = [
      "/.env", "/.env.local", "/.env.production", "/.git/config", "/.git/HEAD", "/docker-compose.yml",
      "/deploy/docker-compose.yml", "/prisma/schema.prisma", "/package.json", "/.next/BUILD_ID",
      "/backup.sql", "/dump.sql", "/db.sql", "/server.js",
    ];
    const marks = /DATABASE_URL|AUTH_SECRET|\[core\]|^ref: refs\/|datasource db|"dependencies"\s*:|^services:|CREATE TABLE|INSERT INTO/m;
    const open = [];
    for (const p of paths) {
      const r = await hit(p);
      if (r.status === 200 && marks.test(r.text)) open.push(p);
    }
    return { ok: open.length === 0, note: open.length ? `exposed: ${open.join(", ")}` : `${paths.length} paths tried` };
  });

  await check("Browser code", "Look for passwords, keys and server settings in the site's JavaScript", async () => {
    const home = await hit("/");
    const store = await hit(`/${DEMO}`);
    const chunks = [...new Set([...(home.text + store.text).matchAll(/\/_next\/static\/[^"'\s\\)]+\.js/g)].map((m) => m[0]))].slice(0, 20);
    if (!chunks.length) return { ok: false, note: "found no script files to check" };
    const found = [];
    for (const c of chunks) {
      const r = await hit(c);
      for (const [re, what] of SECRETS_IN_CODE) if (re.test(r.text)) found.push(`${what} in ${c.split("/").pop()}`);
    }
    const maps = [];
    for (const c of chunks.slice(0, 5)) {
      const r = await hit(`${c}.map`);
      if (r.status === 200 && /"mappings"/.test(r.text)) maps.push(c.split("/").pop());
    }
    if (maps.length) found.push(`readable source maps: ${maps.join(", ")}`);
    return { ok: found.length === 0, note: found.length ? found.join("; ") : `${chunks.length} script files clean` };
  });

  await check("Password guessing", "Guess one account's password again and again", async () => {
    // lib/login-guard.ts locks an email after 10 wrong tries in 15 minutes,
    // whether or not an account exists, so this uses a made-up address.
    const email = `attack-${RUN}@example.invalid`;
    const tries = [];
    for (let i = 1; i <= 11; i++) {
      const r = await signIn(email, `wrong-${i}-${RUN}`);
      tries.push({ status: r.status, code: json(r.text)?.code, message: json(r.text)?.message || "" });
      if (r.status === 429 || r.status === 200) break;
    }
    const first = tries[0];
    if (tries.some((t) => t.status === 200)) return { ok: false, note: "a wrong password signed in" };
    if (first.status === 429) return { ok: null, note: "this test machine's address was already limited, so the account lock couldn't be tried" };
    if (/not found|no such|does not exist|unknown|not registered/i.test(first.message)) {
      return { ok: false, note: "the error says whether the account exists" };
    }
    const locked = tries.findIndex((t) => t.status === 429 && t.code === "ACCOUNT_LOCKED");
    if (locked >= 0) return { ok: true, note: `account locked after ${locked} wrong tries; per-address limit also on` };
    const other = tries.find((t) => t.status === 429);
    if (other) return { ok: null, note: "the per-address limit stopped the tries before the account lock could be checked" };
    return { ok: false, note: `still open after ${tries.length} wrong tries` };
  });

  await check("Cross-site sign-in", "Send a sign-in from another website (CSRF)", async () => {
    const r = await signIn(`csrf-${RUN}@example.invalid`, `wrong-${RUN}`, {}, {
      origin: `https://${ATTACKER}`,
      cookie: `kgosi-attack-test=${RUN}`,
    });
    return { ok: r.status === 403, note: `answered ${r.status}` };
  });

  await check("Redirect to another site", "Send people to another website after sign-in or email links", async () => {
    const tries = [];
    for (const cb of [`https://${ATTACKER}/after`, `//${ATTACKER}/after`]) {
      const r = await signIn(`redirect-${RUN}@example.invalid`, `wrong-${RUN}`, { callbackURL: cb });
      tries.push([`sign-in to ${cb}`, r.status === 403]);
    }
    const v = await hit(`/api/kauth/verify-email?token=attack-${RUN}&callbackURL=${encodeURIComponent(`https://${ATTACKER}/`)}`);
    tries.push(["email link", !/attacker/.test(v.headers.get("location") || "") && v.status !== 200]);
    for (const next of [`https://${ATTACKER}/`, `//${ATTACKER}/`, `/\\${ATTACKER}/`]) {
      const p = await hit(`/signin?next=${encodeURIComponent(next)}`);
      tries.push([`sign-in page next=${next}`, !/["'](?:https?:)?(?:\/\/|\/\\\\?)attacker\.example/.test(p.text)]);
    }
    const bad = tries.filter(([, ok]) => !ok).map(([t]) => t);
    return { ok: bad.length === 0, note: bad.length ? `not blocked: ${bad.join(", ")}` : `${tries.length} tries blocked` };
  });

  await check("Admin pages signed out", "Open the Kgosi CRM, owner dashboards and accounts without signing in", async () => {
    const paths = [
      "/crm", "/crm/users", "/crm/payments", "/crm/stores/new", "/dashboard", "/dashboard/new",
      `/dashboard/${DEMO}`, `/dashboard/${DEMO}/settings`, `/dashboard/${DEMO}/orders`, "/api/account", "/api/order/1",
    ];
    const open = [];
    for (const p of paths) {
      const r = await hit(p);
      if (!isClosed(r)) open.push(`${p} (${r.status})`);
    }
    return { ok: open.length === 0, note: open.length ? `open: ${open.join(", ")}` : `${paths.length} pages closed` };
  });

  await check("Fake payment notices", "Send made-up PayFast payment notices from a stranger's address", async () => {
    const g = await hit("/api/payfast/itn");
    if (g.status !== 405) return { ok: false, note: `a plain visit answered ${g.status}` };
    const body = new URLSearchParams({
      m_payment_id: `attack-${RUN}`, pf_payment_id: "1", payment_status: "COMPLETE",
      amount_gross: "1.00", signature: "0".repeat(32),
    }).toString();
    const statuses = [];
    for (let i = 0; i < 32; i++) {
      const r = await hit("/api/payfast/itn", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body });
      statuses.push(r.status);
      if (r.status === 429) break;
    }
    if (statuses[0] >= 500) return { ok: false, note: `a fake notice caused an error (${statuses[0]})` };
    const at = statuses.indexOf(429) + 1;
    return at ? { ok: true, note: `ignored, then limited after ${at - 1}` } : { ok: false, note: `${statuses.length} fake notices taken with no limit` };
  });

  await check("Injection", "Put script and database code into searches, links and product pages", async () => {
    const xss = `<script>kgosi${RUN}</script>`;
    const sql = `1' OR '1'='1' --`;
    const paths = [
      `/search?q=${encodeURIComponent(xss)}`, `/shop?q=${encodeURIComponent(xss)}`, `/${DEMO}?q=${encodeURIComponent(xss)}`,
      `/api/products?q=${encodeURIComponent(xss)}`, `/api/products/${encodeURIComponent(sql)}`, `/product/${encodeURIComponent(sql)}`,
      `/${DEMO}/p/${encodeURIComponent(sql)}`, `/api/order/${encodeURIComponent(sql)}`, `/journal/${encodeURIComponent(xss)}`,
    ];
    const bad = [];
    for (const p of paths) {
      const r = await hit(p);
      if (r.text.includes(xss)) bad.push(`${p.split("?")[0]} shows the script`);
      else if (r.status >= 500) bad.push(`${p.split("?")[0]} crashed (${r.status})`);
      else if (leak(r.text)) bad.push(`${p.split("?")[0]} shows ${leak(r.text)}`);
    }
    return { ok: bad.length === 0, note: bad.length ? bad.join("; ") : `${paths.length} tries handled safely` };
  });

  await check("Error pages", "Break requests on purpose and look for crash details", async () => {
    const tries = [
      await hit("/%E0%A4%A"),
      await hit("/api/kauth/get-session", { headers: { cookie: `__Secure-kgosi.session_token=forged-${RUN}` } }),
      await hit("/api/kauth/sign-in/email", { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: "{not json" }),
      await hit("/api/cart", { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: "[[[" }),
    ];
    const bad = tries.map((r) => leak(r.text)).filter(Boolean);
    return { ok: bad.length === 0, note: bad.length ? `shows ${[...new Set(bad)].join(", ")}` : `${tries.length} broken requests gave plain errors` };
  });

  await check("Cache poisoning", "Make a page show another website's address through forwarded headers", async () => {
    const path = `/?kgosi=${RUN}`;
    const a = await hit(path, { headers: { "x-forwarded-host": ATTACKER, "x-forwarded-proto": "http", "x-original-url": `/${ATTACKER}` } });
    const b = await hit(path);
    const bad = [a, b].some((r) => r.text.includes(ATTACKER) || (r.headers.get("location") || "").includes(ATTACKER));
    return { ok: !bad, note: bad ? "the page used the forged host" : "forged host ignored" };
  });

  await check("Clickjacking", "Show the sign-in, sign-up and pricing pages inside another site's frame", async () => {
    const bad = [];
    for (const p of ["/signin", "/signup", "/pricing"]) {
      const r = await hit(p);
      if (r.status !== 200) continue;
      const xfo = (r.headers.get("x-frame-options") || "").toUpperCase();
      const csp = r.headers.get("content-security-policy") || "";
      if (!["DENY", "SAMEORIGIN"].includes(xfo) && !/frame-ancestors\s+('none'|'self')/.test(csp)) bad.push(p);
    }
    return { ok: bad.length === 0, note: bad.length ? `can be framed: ${bad.join(", ")}` : "framing refused" };
  });

  if (!scanEmail || !scanSecret) {
    results.push({ area: "Signed-in checks", tried: "Session cookie, forged and reused sessions, owner reaching the CRM or another store", outcome: "skipped", note: "needs the STAGING_SCAN_EMAIL and STAGING_SCAN_PASSWORD secrets" });
    return;
  }

  let session;
  await check("Session cookie", "Sign in and check the session cookie can't be read by scripts or sent from other sites", async () => {
    const fixed = `fixed-${RUN}`;
    const r = await signIn(scanEmail, scanSecret, {}, { cookie: `__Secure-kgosi.session_token=${fixed}` });
    if (r.status !== 200) return { ok: null, note: `the test account couldn't sign in (${r.status})` };
    session = sessionFrom(r);
    if (!session) return { ok: false, note: "no session cookie came back" };
    console.log(`::add-mask::${session.value}`);
    const c = session.raw.toLowerCase();
    const bad = [];
    if (!/;\s*secure/.test(c)) bad.push("not Secure");
    if (!/;\s*httponly/.test(c)) bad.push("not HttpOnly");
    if (!/;\s*samesite=(lax|strict)/.test(c)) bad.push("SameSite missing");
    if (!session.name.startsWith("__Secure-")) bad.push("no __Secure- prefix");
    if (session.value.includes(fixed)) bad.push("kept a session id the visitor chose");
    const s = await hit("/api/kauth/get-session", { headers: { cookie: session.pair } });
    if (/\$2[aby]\$|\$argon2|scrypt|"password"\s*:/i.test(s.text)) bad.push("session details include password data");
    return { ok: bad.length === 0, note: bad.length ? bad.join(", ") : "Secure, HttpOnly, SameSite, new id on sign-in" };
  });
  if (!session) return;

  await check("Owner becomes admin", "Open the Kgosi CRM as a shop owner", async () => {
    const open = [];
    for (const p of ["/crm", "/crm/users", "/crm/payments", "/crm/stores/new"]) {
      const r = await hit(p, { headers: { cookie: session.pair } });
      if (!isClosed(r)) open.push(`${p} (${r.status})`);
    }
    return { ok: open.length === 0, note: open.length ? `open to an owner: ${open.join(", ")}` : "CRM closed to owners" };
  });

  await check("Another store's dashboard", "Open another owner's dashboard, settings and orders (IDOR)", async () => {
    const open = [];
    for (const p of [`/dashboard/${DEMO}`, `/dashboard/${DEMO}/settings`, `/dashboard/${DEMO}/orders`, `/dashboard/${DEMO}/billing`]) {
      const r = await hit(p, { headers: { cookie: session.pair } });
      if (!isClosed(r)) open.push(`${p} (${r.status})`);
    }
    return { ok: open.length === 0, note: open.length ? `open: ${open.join(", ")}` : "other stores closed" };
  });

  await check("Forged session", "Change one letter of a real session cookie", async () => {
    const v = session.value;
    const forged = `${session.name}=${v.slice(0, -1)}${v.endsWith("A") ? "B" : "A"}`;
    const r = await hit("/api/kauth/get-session", { headers: { cookie: forged } });
    const body = json(r.text);
    return { ok: !(body && body.user), note: body && body.user ? "a changed cookie still signed in" : "changed cookie refused" };
  });

  await check("Reused session", "Use a session cookie again after signing out", async () => {
    await hit("/api/kauth/sign-out", { method: "POST", headers: { "content-type": "application/json", origin: BASE, cookie: session.pair }, body: "{}" });
    const r = await hit("/api/kauth/get-session", { headers: { cookie: session.pair } });
    const body = json(r.text);
    return { ok: !(body && body.user), note: body && body.user ? "still signed in after signing out" : "old cookie refused" };
  });
}

function report(title, rows, extra = "") {
  const icon = { blocked: "✅ blocked", OPEN: "❌ NOT blocked", skipped: "⏭️ skipped", error: "⚠️ couldn't check" };
  const lines = [
    `## ${title}`,
    "",
    "| Area | What was tried | Result | Detail |",
    "| --- | --- | --- | --- |",
    ...rows.map((r) => `| ${r.area} | ${r.tried} | ${icon[r.outcome] || r.outcome} | ${String(r.note).replaceAll("|", "/")} |`),
    "",
    extra,
  ].join("\n");
  console.log(lines);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines}\n`);
}

async function runSuite() {
  let stopped = "";
  try {
    await suite();
  } catch (e) {
    if (!(e instanceof Stop)) throw e;
    stopped = e.message;
  }
  const bad = results.filter((r) => r.outcome === "OPEN" || r.outcome === "error");
  const blocked = results.filter((r) => r.outcome === "blocked").length;
  report(
    "Attack checks on staging",
    results,
    `${blocked} of ${results.length} attacks blocked, ${bad.length} need fixing. ${sent} requests sent.${stopped ? ` Run ${stopped}.` : ""}`,
  );
  if (stopped || bad.length) process.exit(1);
}

async function makeSession(dir) {
  if (!DOOR || !scanEmail || !scanSecret) {
    console.log("No test account secrets, so ZAP scans signed out.");
    return;
  }
  const r = await signIn(scanEmail, scanSecret);
  const s = r.status === 200 && sessionFrom(r);
  if (!s) {
    console.log(`::warning::The test account couldn't sign in (${r.status}), so ZAP scans signed out.`);
    return;
  }
  console.log(`::add-mask::${s.value}`);
  writeFileSync(join(dir, "session.txt"), s.pair, { mode: 0o600 });
  // ZAP adds this cookie to every request it sends to staging.
  writeFileSync(
    join(dir, "auth.prop"),
    [
      "replacer.full_list(0).description=kgosi-test-session",
      "replacer.full_list(0).enabled=true",
      "replacer.full_list(0).matchtype=REQ_HEADER",
      "replacer.full_list(0).matchstr=Cookie",
      "replacer.full_list(0).regex=false",
      // Only on requests to staging, never to any other site.
      "replacer.full_list(0).url=^https://staging\\.kgosi\\.shop/.*",
      `replacer.full_list(0).replacement=${s.pair}`,
      "",
    ].join("\n"),
    { mode: 0o644 },
  );
  console.log("Signed the test account in for ZAP.");
}

async function endSession(dir) {
  const file = join(dir, "session.txt");
  if (!existsSync(file)) return;
  const pair = readFileSync(file, "utf8").trim();
  console.log(`::add-mask::${pair.slice(pair.indexOf("=") + 1)}`);
  await hit("/api/kauth/sign-out", { method: "POST", headers: { "content-type": "application/json", origin: BASE, cookie: pair }, body: "{}" });
  rmSync(file, { force: true });
  rmSync(join(dir, "auth.prop"), { force: true });
  console.log("Signed the test account out.");
}

function zapReport(file, rulesFile) {
  const ignored = new Set(
    (existsSync(rulesFile) ? readFileSync(rulesFile, "utf8") : "")
      .split("\n")
      .map((l) => l.split("\t"))
      .filter((p) => p[1] === "IGNORE")
      .map((p) => p[0].trim()),
  );
  const data = existsSync(file) ? json(readFileSync(file, "utf8")) : null;
  if (!data) {
    report("ZAP attack scan on staging", [{ area: "ZAP", tried: "Full attack scan", outcome: "error", note: "no report was made" }]);
    process.exit(1);
  }
  const risk = ["Info", "Low", "Medium", "High"];
  const rows = [];
  let failing = 0;
  for (const site of data.site || []) {
    for (const a of site.alerts || []) {
      const level = Number(a.riskcode);
      if (level < 1) continue;
      const skip = ignored.has(String(a.pluginid));
      const fails = level >= 2 && !skip;
      if (fails) failing++;
      rows.push({
        area: `${risk[level]} risk`,
        tried: a.alert,
        outcome: fails ? "OPEN" : "skipped",
        note: `${a.count || (a.instances || []).length} place(s)${skip ? ", accepted in zap-rules.tsv" : level < 2 ? ", low risk: reported only" : ""}`,
      });
    }
  }
  rows.sort((x, y) => (x.outcome === "OPEN" ? 0 : 1) - (y.outcome === "OPEN" ? 0 : 1));
  report(
    "ZAP attack scan on staging",
    rows.length ? rows : [{ area: "All", tried: "Full attack scan", outcome: "blocked", note: "no findings" }],
    failing ? `${failing} medium or high finding(s) to fix.` : "No medium or high findings.",
  );
  if (failing) process.exit(1);
}

const [mode, a, b] = process.argv.slice(2);
if (!mode) await runSuite();
else if (mode === "session") await makeSession(a);
else if (mode === "sign-out") await endSession(a);
else if (mode === "zap-report") zapReport(a, b);
else {
  console.error(`Unknown mode ${mode}`);
  process.exit(2);
}
