import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

// Dual-environment test setup via Vitest projects:
//  - "node"  → API / lib tests (*.test.ts, excluding *.dom.test.ts).
//  - "jsdom" → component tests (*.test.tsx and *.dom.test.ts).
const alias = { "@": path.resolve(__dirname, ".") };

export default defineConfig({
  test: {
    passWithNoTests: true,
    // All suites share ONE Postgres test database (sir_miyaki_test). Running test
    // files in parallel lets DB-mutating suites race each other (e.g. one suite
    // creating Drop/Customer rows while another asserts absolute row counts),
    // which is flaky. Serialize files so each suite owns the DB for its duration.
    fileParallelism: false,
    projects: [
      {
        plugins: [react()],
        resolve: { alias },
        test: {
          name: "node",
          globals: true,
          environment: "node",
          include: ["**/*.test.ts"],
          exclude: ["node_modules", ".next", "dist", "**/*.dom.test.ts"],
          setupFiles: ["./vitest.setup.ts"],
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
          exclude: ["node_modules", ".next", "dist"],
          setupFiles: ["./vitest.setup.ts"],
        },
      },
    ],
  },
});
