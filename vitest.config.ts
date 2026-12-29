import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

// Dual-environment test setup via Vitest projects:
//  - "node"  → API / lib tests (*.test.ts, excluding *.dom.test.ts).
//  - "jsdom" → component tests (*.test.tsx and *.dom.test.ts).
const alias = { "@": path.resolve(__dirname, ".") };
// Node 25 and later define their own localStorage, which is undefined unless
// a file is given, and it hides jsdom's: component tests that use localStorage
// break. Both projects' test workers run with Node's own Web Storage off.
const execArgv = ["--no-experimental-webstorage"];

export default defineConfig({
  test: {
    passWithNoTests: true,
    // Default per-test timeout. Bumped from Vitest's 5s because a few render/DB
    // tests intermittently exceed 5s under full-suite CPU contention on this box
    // (e.g. rendering the full product grid), which is flakiness, not failure.
    testTimeout: 20_000,
    // All suites share ONE Postgres test database (sir_miyaki_test). Running test
    // files in parallel lets DB-mutating suites race each other (e.g. one suite
    // creating Drop/Customer rows while another asserts absolute row counts),
    // which is flaky. Serialize files so each suite owns the DB for its duration.
    fileParallelism: false,
    // Coverage (npm run test:coverage). Counts the app's own code: pages and
    // API routes, components and lib. The thresholds are a floor that CI
    // enforces: raise them as tests are added, never lower them.
    coverage: {
      provider: "v8",
      include: ["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}"],
      exclude: ["**/*.test.{ts,tsx}", "**/*.d.ts", "**/*.module.css"],
      reporter: ["text-summary", "json-summary", "html", "lcov"],
      reportsDirectory: "./coverage",
      // Measured on 2026-12-12: 94.99% statements and lines, 90.27% branches,
      // 88.54% functions. Goal is 100%.
      thresholds: { statements: 96, branches: 92, functions: 93, lines: 96 },
    },
    projects: [
      {
        plugins: [react()],
        resolve: { alias },
        test: {
          name: "node",
          globals: true,
          environment: "node",
          include: ["**/*.test.ts"],
          exclude: ["node_modules", ".next", "dist", ".stryker-tmp", "**/*.dom.test.ts"],
          setupFiles: ["./vitest.setup.ts"],
          execArgv,
        },
      },
      {
        plugins: [react()],
        resolve: { alias },
        test: {
          name: "jsdom",
          globals: true,
          environment: "jsdom",
          include: ["**/*.test.tsx", "**/*.dom.test.ts"],
          exclude: ["node_modules", ".next", "dist", ".stryker-tmp"],
          setupFiles: ["./vitest.setup.ts"],
          execArgv,
        },
      },
    ],
  },
});
