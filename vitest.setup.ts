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

// next/font loaders (next/font/google, next/font/local) only work under Next's
// SWC transform; imported directly under Vitest they throw "X is not a function".
// Stub them so any component that pulls in the font wiring (e.g. app/layout.tsx)
// renders in jsdom/node tests. A Proxy returns a font-descriptor stub for ANY
// font name, so new fonts added later need no test changes.
import { vi, afterEach } from "vitest";
const fontStub = () => ({
  className: "font-mock",
  variable: "--font-mock",
  style: { fontFamily: "mock" },
});
// Vitest validates NAMED imports against the mock's real keys, so each Google
// font loader used in the app (see app/fonts.ts) must be an explicit export.
// Add new font names here if a component imports another loader directly.
vi.mock("next/font/google", () => ({
  Instrument_Serif: fontStub,
  Archivo: fontStub,
  JetBrains_Mono: fontStub,
}));
vi.mock("next/font/local", () => ({ default: fontStub }));

// jest-dom matchers are available for component (jsdom) tests; harmless in node tests.
import "@testing-library/jest-dom/vitest";

// Spec 0023 made the SM_API seam isomorphic: screens call DB-direct readers
// registered on globalThis (server) and fall back to a relative fetch() (client).
// Under jsdom `window` exists, so a screen test would take the fetch branch and a
// relative URL has no origin → it throws. Register the server readers here (after
// DATABASE_URL is set above) so screen components render from the seeded TEST DB.
// Dynamic import: a static import would hoist above the env setup and bind Prisma
// to the wrong database.
await import("@/lib/server-data");

// The shop keeps its filters in the URL (history.pushState). Reset the URL after
// each jsdom test so one test's filters never leak into the next render.
if (typeof window !== "undefined") {
  afterEach(() => window.history.replaceState(null, "", "/"));
}
