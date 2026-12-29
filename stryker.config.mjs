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
  // Added to each test's normal run time (times 1.5) before a mutant counts
  // as stuck.
  timeoutMS: 10_000,
  // Mutants in values set once at start-up would need every test to rerun.
  ignoreStatic: true,
  reporters: ["clear-text", "dots", "html", "json"],
  htmlReporter: { fileName: "reports/mutation/index.html" },
  jsonReporter: { fileName: "reports/mutation/mutation.json" },
  // Report only for now. Once the first score is known, set `break` to it so
  // the score can only go up.
  thresholds: { high: 80, low: 60, break: null },
  // Stryker puts "// @ts-nocheck" at the top of the files it copies so that
  // mutants don't fail type checks. From Stryker 10.2 that reached app/ too,
  // ahead of each server action's "use server" line, so the test that finds
  // every server action by that line found none. Vitest doesn't type-check,
  // so the header is only needed on the files Stryker mutates.
  disableTypeChecks: "lib/**/*.{ts,tsx}",
  tempDirName: ".stryker-tmp",
  cleanTempDir: "always",
};
