// Global test setup, evaluated before any test file (and its imports) load,
// so process.env is set before lib/db.ts reads DATABASE_URL.
//
// Force the suite to run against the dedicated TEST database. This both removes
// the need for every test run to prefix `DATABASE_URL=...sir_miyaki_test` and,
// critically, protects the dev database (`sir_miyaki`) from being truncated by
// seed/integration tests. An explicit URL that already targets *_test is kept.
const TEST_DATABASE_URL =
  "postgresql://postgres@127.0.0.1:5433/sir_miyaki_test?schema=public";
if (!process.env.DATABASE_URL || !/sir_miyaki_test/.test(process.env.DATABASE_URL)) {
  process.env.DATABASE_URL = TEST_DATABASE_URL;
}

// jest-dom matchers are available for component (jsdom) tests; harmless in node tests.
import "@testing-library/jest-dom/vitest";
