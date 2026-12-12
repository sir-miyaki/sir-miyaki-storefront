// Kgosi — end-to-end (browser) tests: real shopper journeys against a real
// production build and a real Postgres test database.
//
//   npm run test:e2e            (needs a built app: see e2e/README.md)
//
// In CI (.github/workflows/e2e.yml) the standalone server is started by the
// workflow, so `webServer` is only used locally when E2E_BASE_URL is unset.
import { defineConfig, devices } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3100);
const baseURL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${PORT}`;

// These tests create accounts, orders and newsletter sign-ups, so they may
// only ever run against a server on this machine: never staging or the live
// store. Anything else stops the run before a single test starts.
const host = new URL(baseURL).hostname;
if (!["127.0.0.1", "localhost", "[::1]", "::1"].includes(host)) {
  throw new Error(`E2E tests only run against a local server, not ${host}.`);
}

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  // Chromium only: it treats 127.0.0.1 as a secure origin, so the app's
  // Secure session cookie and its upgrade-insecure-requests policy work over
  // plain http here, as they do over https in production.
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: `node .next/standalone/server.js`,
        url: baseURL,
        reuseExistingServer: true,
        timeout: 60_000,
        env: { PORT: String(PORT), HOSTNAME: "127.0.0.1" },
      },
});
