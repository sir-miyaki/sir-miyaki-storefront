// Photographs pages of the staging site on desktop and phone, for checking the
// look of what is deployed. Read-only: it opens pages and changes nothing.
//
// Runs only in GitHub Actions (.github/workflows/staging-look.yml), which
// passes the staging password from the STAGING_PASSWORD secret in the
// environment. The password is never printed, written to a file or put in
// the pictures.
//
//   STAGING_URL=https://staging.kgosi.shop STAGING_USER=kgosi STAGING_PASS=... \
//     node scripts/staging-screens.mjs out-dir / /pricing /kgosi-demo-streetwear
import { chromium } from "@playwright/test";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const [outDir = "staging-screens", ...given] = process.argv.slice(2);
const base = process.env.STAGING_URL ?? "";
const username = process.env.STAGING_USER ?? "";
const password = process.env.STAGING_PASS ?? "";

const host = (() => {
  try {
    return new URL(base).hostname;
  } catch {
    return "";
  }
})();
// Staging only: never the live store.
if (!/^staging\./.test(host)) {
  console.error("STAGING_URL must be the staging site (a host starting with staging.)");
  process.exit(1);
}
if (!username || !password) {
  console.error("STAGING_USER and STAGING_PASS are needed");
  process.exit(1);
}

// Paths only, on the staging host: no other site can be named.
const paths = (given.length ? given : ["/", "/pricing", "/about", "/refunds", "/signin", "/signup", "/kgosi-demo-streetwear"])
  .filter((p) => /^\/[A-Za-z0-9/_.?=&-]*$/.test(p) && !p.startsWith("//"));

const sizes = [
  { name: "desktop", viewport: { width: 1440, height: 900 }, isMobile: false },
  { name: "phone", viewport: { width: 390, height: 844 }, isMobile: true },
];

await mkdir(outDir, { recursive: true });
const browser = await chromium.launch();
let failed = 0;
try {
  for (const size of sizes) {
    const context = await browser.newContext({
      viewport: size.viewport,
      isMobile: size.isMobile,
      httpCredentials: { username, password, origin: new URL(base).origin },
      reducedMotion: "no-preference",
    });
    const page = await context.newPage();
    for (const p of paths) {
      const file = path.join(outDir, `${size.name}_${p.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_|_$/g, "") || "home"}.png`);
      try {
        const res = await page.goto(new URL(p, base).toString(), { waitUntil: "networkidle", timeout: 45_000 });
        await page.evaluate(() => document.fonts.ready);
        await page.screenshot({ path: file, fullPage: true });
        console.log(`${size.name} ${p}: ${res?.status() ?? "no response"}`);
      } catch (err) {
        failed += 1;
        console.log(`${size.name} ${p}: failed (${err instanceof Error ? err.message.split("\n")[0] : "error"})`);
      }
    }
    await context.close();
  }
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
