// Kgosi — gentle load test for STAGING ONLY (k6).
//
// Staging and the live store share one small server, so this stays light:
// at most 5 simulated shoppers browsing the Kgosi site (home, pricing, the
// three demo stores and a product in each) for about 3 minutes. It only
// reads: no sign-ups, carts or orders are written. It stops early if pages get slow or fail, never follows
// a redirect, and can't reach the live store. A page whose connection never
// opened is asked for once more after 2 seconds, so one short network drop
// doesn't end the run. A page that opened but hangs is not asked for again.
import http from "k6/http";
import { check, sleep } from "k6";
import encoding from "k6/encoding";

const BASE = "https://staging.kgosi.shop";
// Trimmed the same way the deploy trims it before hashing.
const password = (__ENV.STAGING_PASSWORD || "").trim();
if (!password) throw new Error("STAGING_PASSWORD is not set");
const user = __ENV.STAGING_USER || "kgosi";
const auth = { Authorization: `Basic ${encoding.b64encode(`${user}:${password}`)}` };

export const options = {
  stages: [
    { duration: "45s", target: 5 },
    { duration: "2m", target: 5 },
    { duration: "15s", target: 0 },
  ],
  thresholds: {
    // Failed requests, retries included, must stay under 2% of the run. This
    // one doesn't stop the run early: a dropped first try that answers on the
    // second would otherwise end it. The checks below still stop it early.
    http_req_failed: ["rate<0.02"],
    // Stop the run as soon as the server shows strain.
    http_req_duration: [{ threshold: "p(95)<2000", abortOnFail: true, delayAbortEval: "30s" }],
    // A server error, a redirect, a missing page or no answer even on the
    // second try fails its check; stop early then.
    checks: [{ threshold: "rate>0.99", abortOnFail: true, delayAbortEval: "20s" }],
  },
  maxRedirects: 0,
  blockHostnames: ["kgosi.shop", "www.kgosi.shop"],
  userAgent: "kgosi-staging-loadtest/1.0",
};

// Kgosi pages since the platform build: the old single-shop addresses
// (/shop, /product/..., /api/products) now redirect, and maxRedirects is 0.
// The demo stores and products come from the migration
// prisma/migrations/20261213100000_kgosi_demo_stores; update this list if
// that seed changes.
const PAGES = [
  "/",
  "/pricing",
  "/kgosi-demo-streetwear",
  "/kgosi-demo-streetwear/p/grid-beanie",
  "/kgosi-demo-bakery",
  "/kgosi-demo-bakery/p/sourdough-loaf",
  "/kgosi-demo-beauty",
  "/kgosi-demo-beauty/p/marula-face-oil",
];

// k6 error codes for a connection that never opened: a name lookup that
// failed (1100, 1101) or a connection attempt that failed, timed out or was
// refused (1210 to 1213). Blocked addresses (1110, 1111) are never retried.
const NOT_CONNECTED = new Set([1100, 1101, 1210, 1211, 1212, 1213]);

export default function () {
  for (const path of PAGES) {
    let res = http.get(`${BASE}${path}`, { headers: auth, timeout: "20s", tags: { page: path } });
    // Ask once more only when the connection never opened, so nothing reached
    // staging. A hang, a reset or a server error is not asked for again.
    if (NOT_CONNECTED.has(res.error_code)) {
      sleep(2);
      res = http.get(`${BASE}${path}`, { headers: auth, timeout: "20s", tags: { page: path, retry: "yes" } });
    }
    check(res, { [`${path} answers 200`]: (r) => r.status === 200 });
    sleep(1 + Math.random() * 2); // a person reading, not a bot hammering
  }
}
