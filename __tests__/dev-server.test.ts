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
  if (proc && !proc.killed) {
    proc.kill("SIGKILL");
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
      const deadline = Date.now() + 150_000;
      let res: Response | undefined;
      let lastErr: unknown;
      while (Date.now() < deadline) {
        if (proc.exitCode !== null) {
          throw new Error(`next dev exited early (code ${proc.exitCode})`);
        }
        try {
          res = await fetch(url, {
            signal: AbortSignal.timeout(8000),
          });
          if (res.ok) break;
        } catch (e) {
          lastErr = e;
        }
        await new Promise((r) => setTimeout(r, 750));
      }

      if (!res) {
        throw new Error(
          `dev server never answered at ${url}: ${String(lastErr)}`,
        );
      }

      expect(res.status).toBe(200);
      const html = await res.text();
      // Verbatim placeholder copy from app/page.tsx.
      expect(html).toMatch(/Sir Miyaki/);
      // Root layout applies the theme attribute on <html> (AC3, served form).
      expect(html).toMatch(/data-theme="miyaki"/);
    },
    180_000,
  );
});
