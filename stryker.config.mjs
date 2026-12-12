// Kgosi — mutation testing (Stryker) on the code that guards money and
// accounts. Stryker makes small deliberate bugs ("mutants") in these files and
// checks that some test fails for each one. A mutant that survives points at
// behaviour no test pins down.
//
//   npm run test:mutation      (needs the test database, like `npm test`)
//
// CI: .github/workflows/mutation.yml (weekly, by hand, and once when this
// setup changes; report only).
/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  testRunner: "vitest",
  vitest: { configFile: "vitest.config.ts" },
  mutate: [
    "lib/order.ts",
    "lib/order-access.ts",
    "lib/auth.ts",
    "lib/cart.ts",
    "lib/stock.ts",
    "lib/rate-limit.ts",
    "lib/http.ts",
    "lib/money.ts",
    "lib/shipping.ts",
  ],
  coverageAnalysis: "perTest",
  // The suite shares one test database, so mutants run one at a time.
  concurrency: 1,
  timeoutMS: 30_000,
  reporters: ["clear-text", "progress", "html", "json"],
  htmlReporter: { fileName: "reports/mutation/index.html" },
  jsonReporter: { fileName: "reports/mutation/mutation.json" },
  // Report only for now. Once the first score is known, set `break` to it so
  // the score can only go up.
  thresholds: { high: 80, low: 60, break: null },
  tempDirName: ".stryker-tmp",
  cleanTempDir: "always",
};
