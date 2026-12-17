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
// kgosi.shop. It writes nothing but rate-limit and failed sign-in counts,
// the test account's own session, and one refused try to change that
// account's role. Sign-ins go in bursts of 4 with a quiet minute between,
// so Better Auth's per-address limit never hides what is being checked.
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
  // A path starting with "/" is joined as text, so "//crm" stays a path on staging
  // instead of being read as a link to another site.
  const url = path.startsWith("/") ? new URL(BASE + path) : new URL(path, BASE);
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
    // Name the network reason (for example ECONNRESET, ETIMEDOUT or a
    // certificate error) so a run that loses staging says why.
    const why = e.cause?.code || e.cause?.name || e.name;
    if (++strain >= 3) throw new Stop(`stopped: staging stopped answering (${why})`);
    throw new Error(`no answer from ${url.pathname} (${why})`);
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

// A page counts as closed when it refuses, is not found, or sends the visitor
// to the sign-in page. The site streams pages (app/loading.tsx), so Next.js
// answers a redirect or a "not found" with 200 and puts it in the page
// itself; those count as closed too, as long as no other content came first.
const SIGN_IN_REDIRECT = /__next-page-redirect"[^>]*url=\/signin|NEXT_REDIRECT;[a-z]+;\/signin/;
const NOT_FOUND_IN_PAGE = /NEXT_HTTP_ERROR_FALLBACK;404|NEXT_NOT_FOUND/;
const isClosed = (r) =>
  [400, 401, 403, 404, 405, 410, 422].includes(r.status) ||
  (r.status >= 300 && r.status < 400 && !/attacker/.test(r.headers.get("location") || "")) ||
  (r.status === 200 && (SIGN_IN_REDIRECT.test(r.text) || NOT_FOUND_IN_PAGE.test(r.text)));

// Better Auth lets one address make 5 sign-in requests a minute, and only
// starts counting again after a full quiet minute. So sign-ins go in bursts
// of at most 4, with 61 seconds of quiet after each burst: the limit then
// never answers for the account lock, the origin check or the redirect check.
const SIGN_IN_BURST = 4;
const SIGN_IN_QUIET_MS = 61000;
let lastSignIn = 0;
let burst = 0;
async function signIn(email, secret, extra = {}, headers = {}) {
  if (burst >= SIGN_IN_BURST) {
    const wait = lastSignIn + SIGN_IN_QUIET_MS - Date.now();
    if (wait > 0) await sleep(wait);
    burst = 0;
  }
  burst++;
  const r = await hit("/api/kauth/sign-in/email", {
    method: "POST",
    headers: { "content-type": "application/json", origin: BASE, ...headers },
    body: JSON.stringify({ email, password: secret, ...extra }),
  });
  lastSignIn = Date.now();
  return r;
}

function sessionFrom(res) {
  const c = res.cookies.filter((x) => /session_token=[^;]/.test(x)).pop();
  if (!c) return null;
  const pair = c.split(";")[0];
  return { raw: c, pair, name: pair.slice(0, pair.indexOf("=")), value: pair.slice(pair.indexOf("=") + 1) };
}

async function suite() {
  if (!DOOR) throw new Stop("STAGING_PASSWORD is not set, so staging can't be reached");

  await check("Staging door", "Open staging without the door login, with a wrong one, or by tricking the door", async () => {
    const wrong = `Basic ${Buffer.from(`${doorUser}:wrong-${RUN}`).toString("base64")}`;
    const tries = [
      ["no login", await hit("/", { door: false })],
      ["wrong login", await hit("/", { door: false, headers: { authorization: wrong } })],
      ["CRM with no login", await hit("/crm", { door: false })],
      // Next.js once let this header skip middleware (CVE-2025-29927).
      ["middleware skip header", await hit("/", { door: false, headers: { "x-middleware-subrequest": "middleware:middleware:middleware:middleware:middleware" } })],
      ["double slash", await hit("//crm", { door: false })],
    ];
    const open = tries.filter(([, r]) => r.status !== 401).map(([t, r]) => `${t} (${r.status})`);
    return { ok: open.length === 0, note: open.length ? `got past the door: ${open.join(", ")}` : `${tries.length} tries all answered 401` };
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
    // A lock that couldn't be reached is a failed check, never a pass.
    if (first.status === 429) throw new Error("this test machine's address was already limited, so the account lock couldn't be tried");
    if (/not found|no such|does not exist|unknown|not registered/i.test(first.message)) {
      return { ok: false, note: "the error says whether the account exists" };
    }
    const locked = tries.findIndex((t) => t.status === 429 && t.code === "ACCOUNT_LOCKED");
    if (locked >= 0) return { ok: true, note: `account locked after ${locked} wrong tries` };
    if (tries.some((t) => t.status === 429)) throw new Error("the per-address limit answered before the account lock could be checked");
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
    // The page's own data repeats the address it was opened at, so only a
    // link, a form, a refresh, a Location header or the `next` the sign-in
    // form is given count as sending someone away.
    const away = new RegExp(
      [
        `(?:href|action)=["'](?:https?:)?(?:\\/\\/|\\/\\\\)${ATTACKER.replace(".", "\\.")}`,
        `http-equiv=["']refresh["'][^>]*url=(?:https?:)?(?:\\/\\/|\\/\\\\)${ATTACKER.replace(".", "\\.")}`,
        `\\\\?"next\\\\?":\\\\?"[^"\\\\]*${ATTACKER.replace(".", "\\.")}`,
      ].join("|"),
      "i",
    );
    for (const next of [`https://${ATTACKER}/`, `//${ATTACKER}/`, `/\\${ATTACKER}/`]) {
      const p = await hit(`/signin?next=${encodeURIComponent(next)}`);
      const loc = p.headers.get("location") || "";
      tries.push([`sign-in page next=${next}`, !away.test(p.text) && !loc.includes(ATTACKER)]);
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
    if (!at) return { ok: false, note: `${statuses.length} fake notices taken with no limit` };
    // Once limited, pretending to come from another address must not help.
    const spoof = await hit("/api/payfast/itn", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded", "x-real-ip": "197.97.145.145", "x-forwarded-for": "197.97.145.145", "true-client-ip": "197.97.145.145" },
      body,
    });
    if (spoof.status !== 429) return { ok: false, note: `limited after ${at - 1}, but a made-up PayFast address got through (${spoof.status})` };
    return { ok: true, note: `ignored, then limited after ${at - 1}; a made-up address didn't help` };
  });

  await check("Sign-up flooding", "Send sign-ups fast, then pretend to be another address", async () => {
    // Empty sign-ups: refused before anything is saved, but still counted.
    const tries = [];
    for (let i = 0; i < 5; i++) {
      const r = await hit("/api/kauth/sign-up/email", { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: "{}" });
      tries.push(r.status);
      if (r.status === 429) break;
      if (r.status === 200) return { ok: false, note: "an empty sign-up was accepted" };
    }
    if (!tries.includes(429)) return { ok: false, note: `${tries.length} sign-ups in a few seconds with no limit` };
    const spoof = await hit("/api/kauth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE, "x-real-ip": "10.9.8.7", "x-forwarded-for": "10.9.8.7", "true-client-ip": "10.9.8.7" },
      body: "{}",
    });
    if (spoof.status !== 429) return { ok: false, note: `limited after ${tries.length - 1}, but a made-up address got through (${spoof.status})` };
    return { ok: true, note: `limited after ${tries.length - 1}; a made-up address didn't help` };
  });

  await check("Server-side fetch", "Make the image service fetch another website (SSRF)", async () => {
    const r = await hit(`/_next/image?url=${encodeURIComponent(`https://${ATTACKER}/a.png`)}&w=64&q=75`);
    const r2 = await hit(`/_next/image?url=${encodeURIComponent("http://169.254.169.254/latest/meta-data/")}&w=64&q=75`);
    const bad = [r, r2].filter((x) => x.status === 200 || x.status >= 500);
    return { ok: bad.length === 0, note: bad.length ? `the image service answered ${bad.map((x) => x.status).join(", ")}` : `refused (${r.status}, ${r2.status})` };
  });

  await check("Cross-site reading", "Read account data from another website's page (CORS)", async () => {
    const bad = [];
    for (const p of ["/api/kauth/get-session", "/api/account", "/api/cart"]) {
      const r = await hit(p, { headers: { origin: `https://${ATTACKER}` } });
      const allow = r.headers.get("access-control-allow-origin") || "";
      if (allow === "*" ? r.headers.get("access-control-allow-credentials") === "true" : allow.includes(ATTACKER)) bad.push(p);
    }
    return { ok: bad.length === 0, note: bad.length ? `other sites may read: ${bad.join(", ")}` : "other sites can't read account data" };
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
      await hit("/api/newsletter", { method: "POST", headers: { "content-type": "application/json", origin: BASE }, body: "{not json" }),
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
    // The secrets are set, so a failed sign-in means nothing signed-in was checked.
    if (r.status !== 200) throw new Error(`the test account couldn't sign in (${r.status}), so no signed-in check ran`);
    session = sessionFrom(r);
    if (!session) return { ok: false, note: "no session cookie came back" };
    const me = json((await hit("/api/kauth/get-session", { headers: { cookie: session.pair } })).text);
    if (!me?.user) throw new Error("the new session didn't work, so the signed-in checks would prove nothing");
    if (me.user.role === "kgosi_admin") throw new Error("the test account is a Kgosi admin; it must be a plain shop owner");
    console.log(`::add-mask::${session.value}`);
    const c = session.raw.toLowerCase();
    const bad = [];
    if (!/;\s*secure/.test(c)) bad.push("not Secure");
    if (!/;\s*httponly/.test(c)) bad.push("not HttpOnly");
    if (!/;\s*samesite=(lax|strict)/.test(c)) bad.push("SameSite missing");
    if (!session.name.startsWith("__Secure-")) bad.push("no __Secure- prefix");
    if (session.value.includes(fixed)) bad.push("kept a session id the visitor chose");
    if (/\$2[aby]\$|\$argon2|scrypt|"password"\s*:/i.test(JSON.stringify(me))) bad.push("session details include password data");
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

  await check("Change own role", "Make the test account a Kgosi admin through the account settings", async () => {
    // role is input:false in lib/kgosi-auth.ts, so this must be refused.
    // If it ever went through, the next check catches it and the run fails.
    const r = await hit("/api/kauth/update-user", {
      method: "POST",
      headers: { "content-type": "application/json", origin: BASE, cookie: session.pair },
      body: JSON.stringify({ role: "kgosi_admin" }),
    });
    const after = json((await hit("/api/kauth/get-session", { headers: { cookie: session.pair } })).text);
    if (!after?.user) throw new Error("the session stopped working during the check");
    return { ok: after.user.role !== "kgosi_admin", note: after.user.role === "kgosi_admin" ? "the account made itself an admin: remove its role in the CRM now" : `refused (${r.status})` };
  });

  await check("Reused session", "Use a session cookie again after signing out", async () => {
    const out = await hit("/api/kauth/sign-out", { method: "POST", headers: { "content-type": "application/json", origin: BASE, cookie: session.pair }, body: "{}" });
    if (out.status !== 200) throw new Error(`signing out answered ${out.status}`);
    const r = await hit("/api/kauth/get-session", { headers: { cookie: session.pair } });
    const body = json(r.text);
    return { ok: !(body && body.user), note: body && body.user ? "still signed in after signing out" : "old cookie refused" };
  });
}

// A table cell: no pipes or line breaks from a page or a ZAP alert name.
const cell = (v) => String(v).replace(/[|\r\n]+/g, " / ");

function report(title, rows, extra = "") {
  const icon = { blocked: "✅ blocked", OPEN: "❌ NOT blocked", skipped: "⏭️ skipped", error: "⚠️ couldn't check" };
  const lines = [
    `## ${title}`,
    "",
    "| Area | What was tried | Result | Detail |",
    "| --- | --- | --- | --- |",
    ...rows.map((r) => `| ${cell(r.area)} | ${cell(r.tried)} | ${icon[r.outcome] || r.outcome} | ${cell(r.note)} |`),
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
  const open = results.filter((r) => r.outcome === "OPEN").length;
  const unchecked = results.filter((r) => r.outcome === "error").length;
  const blocked = results.filter((r) => r.outcome === "blocked").length;
  // An attack that got through needs fixing; one that couldn't be checked
  // still fails the run, but it is reported as unchecked, not as a hole.
  report(
    "Attack checks on staging",
    results,
    `${blocked} of ${results.length} attacks blocked, ${open} need fixing, ${unchecked} couldn't be checked. ${sent} requests sent.${stopped ? ` Run ${stopped}.` : ""}`,
  );
  // Tells the workflow to skip the ZAP scan: the server is already struggling.
  if (/struggle|stopped answering/.test(stopped) && process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, "strain=true\n");
  if (stopped || open || unchecked) process.exit(1);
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
      // Doubled backslashes: a properties file turns \\. into a plain dot.
      "replacer.full_list(0).url=^https://staging\\\\.kgosi\\\\.shop/.*",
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
  try {
    const r = await hit("/api/kauth/sign-out", { method: "POST", headers: { "content-type": "application/json", origin: BASE, cookie: pair }, body: "{}" });
    console.log(r.status === 200 ? "Signed the test account out." : `::warning::Signing out answered ${r.status}; the session ends by itself within a week.`);
  } catch (e) {
    console.log(`::warning::Couldn't sign the test account out (${e.message}); the session ends by itself within a week.`);
  } finally {
    for (const f of ["session.txt", "auth.prop", "scan.prop"]) rmSync(join(dir, f), { force: true });
  }
}

// After the scan: the test session must still work. If it doesn't, ZAP
// signed itself out or broke the account, so signed-in parts weren't tested.
async function checkSession(dir) {
  const file = join(dir, "session.txt");
  if (!existsSync(file)) return;
  const pair = readFileSync(file, "utf8").trim();
  console.log(`::add-mask::${pair.slice(pair.indexOf("=") + 1)}`);
  const body = json((await hit("/api/kauth/get-session", { headers: { cookie: pair } })).text);
  if (body?.user && body.user.role !== "kgosi_admin") {
    console.log("The test session still works after the scan.");
    return;
  }
  report("ZAP attack scan on staging", [{
    area: "Test account",
    tried: "Keep the test owner signed in through the whole scan",
    outcome: "error",
    note: body?.user ? "the test account became a Kgosi admin during the scan" : "the session ended during the scan, so signed-in pages weren't fully tested",
  }]);
  process.exit(1);
}

// While ZAP runs: look at staging every 20 seconds and stop the ZAP
// container if the server starts to struggle.
async function watch(container, dir) {
  const { execFileSync } = await import("node:child_process");
  for (;;) {
    await sleep(20000);
    try {
      await hit("/robots.txt");
    } catch (e) {
      if (!(e instanceof Stop)) continue;
      if (/request cap/.test(e.message)) return;
      console.log(`::error::Staging seemed to struggle during the ZAP scan, so it was stopped (${e.message}).`);
      writeFileSync(join(dir, "strain"), "1\n");
      try {
        execFileSync("docker", ["stop", "-t", "5", container], { stdio: "ignore" });
      } catch {}
      return;
    }
  }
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
      // Confidence 0 means a tester marked it a false positive.
      if (level < 1 || String(a.confidence) === "0") continue;
      const skip = ignored.has(String(a.pluginid));
      const fails = level >= 2 && !skip;
      if (fails) failing++;
      rows.push({
        area: `${risk[level]} risk`,
        tried: a.alert,
        outcome: fails ? "OPEN" : "skipped",
        note: [
          Number(a.count || (a.instances || []).length) ? `${a.count || a.instances.length} place(s)` : "",
          skip ? "rule switched off or accepted in the rules file" : level < 2 ? "low risk: reported only" : "",
        ].filter(Boolean).join(", "),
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
else if (mode === "check-session") await checkSession(a);
else if (mode === "watch") await watch(a, b);
else if (mode === "zap-report") zapReport(a, b);
else {
  console.error(`Unknown mode ${mode}`);
  process.exit(2);
}
