/**
 * Spec 0001 — Project scaffold (Foundation), live integration.
 * AC2 / verify plan: `npm run dev` serves the placeholder page at `/`.
 *
 * The other scaffold tests only assert the dev script is wired and the route
 * files exist. This test proves the contract end-to-end: it boots `next dev`,
 * waits for it to be ready, fetches `/`, and asserts the placeholder page is
 * served (HTTP 200 + the verbatim heading copy from app/page.tsx).
 *
 * Test files only — never edits implementation.
 */
import { describe, it, expect, afterAll } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import net from "node:net";
import path from "node:path";

const root = path.resolve(__dirname, "..");

async function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, () => {
      const addr = srv.address();
      if (addr && typeof addr === "object") {
        const { port } = addr;
        srv.close(() => resolve(port));
      } else {
        reject(new Error("could not acquire a free port"));
      }
    });
  });
}

let proc: ChildProcess | undefined;

afterAll(() => {
  // npx starts `next dev`, which starts next-server: killing only npx left
  // both running after every test run. The server runs in its own process
  // group, so the whole group is stopped.
  if (proc?.pid) {
    try {
      process.kill(-proc.pid, "SIGKILL");
    } catch {
      // Already gone.
    }
  }
});

describe("AC2 — `npm run dev` serves the placeholder page at /", () => {
  it(
    "boots next dev and serves a 200 with the placeholder content at /",
    async () => {
      const port = await freePort();
      const url = `http://127.0.0.1:${port}/`;

      proc = spawn(
        "npx",
        ["next", "dev", "-p", String(port), "-H", "127.0.0.1"],
        {
          cwd: root,
          stdio: "pipe",
          detached: true,
          env: {
            ...process.env,
            // next dev needs a DATABASE_URL present for any module that reads it;
            // the placeholder page itself touches no DB, but keep the env sane.
            DATABASE_URL:
              process.env.DATABASE_URL ??
              "postgresql://postgres@127.0.0.1:5433/sir_miyaki_test?schema=public",
          },
        },
      );

      proc.stderr?.on("data", () => {});
      proc.stdout?.on("data", () => {});

      // Poll the root route until the dev server compiles and answers.
      // `/` is now a full home page (server fetch + several client components),
      // so a cold `next dev` compile can take well over a minute under load.
      //
      // Each attempt gets one time budget that covers the status line AND the
      // body. `next dev` streams the HTML while it is still compiling, so the
      // 200 can arrive long before the last byte. An abort signal passed to
      // fetch() also governs res.text(), so a short per-attempt timeout used
      // to fire mid-body and fail the whole test (CI run 48984092212, 12 Dec
      // 2026: "The operation was aborted due to timeout" after ~9.5s).
      // Reading the body inside the try means a cut-off read is just retried.
      const deadline = Date.now() + 150_000;
      let status: number | undefined;
      let html: string | undefined;
      let lastErr: unknown;
      while (Date.now() < deadline) {
        if (proc.exitCode !== null) {
          throw new Error(`next dev exited early (code ${proc.exitCode})`);
        }
        const budget = Math.max(1_000, Math.min(60_000, deadline - Date.now()));
        try {
          const res = await fetch(url, { signal: AbortSignal.timeout(budget) });
          const body = await res.text();
          status = res.status;
          if (res.ok) {
            html = body;
            break;
          }
        } catch (e) {
          lastErr = e;
        }
        await new Promise((r) => setTimeout(r, 750));
      }

      if (status === undefined) {
        throw new Error(
          `dev server never answered at ${url}: ${String(lastErr)}`,
        );
      }

      expect(status).toBe(200);
      expect(html).toBeDefined();
      // Verbatim placeholder copy from app/page.tsx.
      expect(html).toMatch(/Kgosi/);
      // Root layout applies the theme attribute on <html> (AC3, served form).
      expect(html).toMatch(/data-theme="base"/);
    },
    180_000,
  );
});
