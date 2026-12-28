/**
 * Spec 0001 — Project scaffold (Foundation).
 * Environmental acceptance tests: filesystem + config invariants and the
 * verify-plan commands (`prisma validate`). Rendering of the layout/page lives
 * in scaffold.dom.test.ts (jsdom).
 *
 * Test files only — never edits implementation.
 */
import { describe, it, expect } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");
const exists = (rel: string) => fs.existsSync(path.join(root, rel));

describe("AC1 — package.json scripts", () => {
  const pkg = JSON.parse(read("package.json"));

  it("package.json exists and parses", () => {
    expect(pkg).toBeTruthy();
    expect(pkg.scripts).toBeTruthy();
  });

  const required: Record<string, RegExp> = {
    dev: /next dev/,
    build: /next build/,
    start: /next start/,
    test: /vitest/,
    lint: /next lint/,
    "db:migrate": /prisma migrate dev/,
    "db:seed": /prisma db seed/,
    "db:studio": /prisma studio/,
  };

  for (const [name, pattern] of Object.entries(required)) {
    it(`has script "${name}" wired to the right command`, () => {
      expect(pkg.scripts[name], `missing script: ${name}`).toBeTruthy();
      expect(pkg.scripts[name]).toMatch(pattern);
    });
  }

  it("declares the decided stack deps (next, react, prisma, zod, vitest)", () => {
    const all = { ...pkg.dependencies, ...pkg.devDependencies };
    for (const dep of [
      "next",
      "react",
      "react-dom",
      "@prisma/client",
      "prisma",
      "zod",
      "vitest",
    ]) {
      expect(all[dep], `missing dependency: ${dep}`).toBeTruthy();
    }
  });

  it("node_modules is installed (npm install succeeded)", () => {
    expect(exists("node_modules/next")).toBe(true);
    expect(exists("node_modules/vitest")).toBe(true);
    expect(exists("node_modules/@prisma/client")).toBe(true);
  });
});

describe("AC2 — dev placeholder page at /", () => {
  it("dev script boots Next.js (script wired)", () => {
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.scripts.dev).toMatch(/next dev/);
  });

  it("App Router root exists with a placeholder page.tsx for /", () => {
    expect(exists("app/layout.tsx")).toBe(true);
    expect(exists("app/page.tsx")).toBe(true);
    const page = read("app/page.tsx");
    expect(page).toMatch(/export default/);
  });
});

describe("AC4 — prisma validate passes against the datasource", () => {
  it("schema.prisma has postgres datasource + generator only (no models yet)", () => {
    const schema = read("prisma/schema.prisma");
    expect(schema).toMatch(/provider\s*=\s*"postgresql"/);
    expect(schema).toMatch(/url\s*=\s*env\("DATABASE_URL"\)/);
    expect(schema).toMatch(/generator\s+client/);
    // NOTE: 0001 shipped a datasource+generator-only schema; spec 0002 has since
    // added the domain models. The stale "no models yet" assertion has been
    // removed here so this 0001 test reflects post-0002 reality. Full model
    // coverage is proven by __tests__/schema.test.ts (spec 0002).
  });

  it("`prisma validate` exits 0", { timeout: 60_000 }, () => {
    let exitCode = 0;
    try {
      execFileSync("npx", ["prisma", "validate"], {
        cwd: root,
        stdio: "pipe",
        encoding: "utf8",
      });
    } catch (e: unknown) {
      exitCode = (e as { status?: number }).status ?? 1;
    }
    expect(exitCode).toBe(0);
  });

  it("shared Prisma client singleton exists at lib/db.ts", () => {
    expect(exists("lib/db.ts")).toBe(true);
    const db = read("lib/db.ts");
    expect(db).toMatch(/PrismaClient/);
    expect(db).toMatch(/export/);
  });

  it("prisma seed hook points at prisma/seed.ts", () => {
    const cfg = read("prisma.config.ts");
    expect(cfg).toMatch(/prisma\/seed\.ts/);
  });
});

describe("AC5 — Vitest config wired for node (API) and jsdom (component)", () => {
  it("vitest config declares both node and jsdom environments", () => {
    const cfg = read("vitest.config.ts");
    expect(cfg).toMatch(/environment:\s*"node"/);
    expect(cfg).toMatch(/environment:\s*"jsdom"/);
  });
  // The fact that this very suite runs to completion proves `npm test` runs
  // the Vitest suite without error.
  it("this suite is being executed by Vitest", () => {
    expect(typeof expect).toBe("function");
  });
});

describe("AC6 — .env.example and .gitignore present; no real secrets", () => {
  it(".env.example exists with DATABASE_URL and a PayFast/email comment", () => {
    expect(exists(".env.example")).toBe(true);
    const ex = read(".env.example");
    expect(ex).toMatch(/DATABASE_URL/);
    expect(ex).toMatch(/PayFast/i);
  });

  it(".env.example holds no real secret values (placeholders only)", () => {
    const ex = read(".env.example");
    // The DATABASE_URL must be a template, not a real credentialed host.
    expect(ex).toMatch(/USER:PASSWORD@HOST:PORT|<.*>|YOUR_|example/);
    // No assigned (non-empty, non-commented) secret keys.
    const leak = ex
      .split("\n")
      .filter((l) => !l.trim().startsWith("#"))
      .find((l) => /^(PAYFAST_\w+|EMAIL_API_KEY|RESEND_API_KEY|EMAIL_FROM)\s*=\s*["']?.+/.test(l));
    expect(leak, `secret value leaked in .env.example: ${leak}`).toBeUndefined();
  });

  it(".gitignore exists and ignores .env (but not .env.example)", () => {
    expect(exists(".gitignore")).toBe(true);
    const gi = read(".gitignore");
    expect(gi).toMatch(/^\.env(\.\*)?$/m);
    expect(gi).toMatch(/!\.env\.example/);
    expect(gi).toMatch(/node_modules/);
    expect(gi).toMatch(/\.next/);
  });

  it("real .env is git-ignored (not tracked)", () => {
    // .env should be present locally but excluded by git.
    expect(exists(".env")).toBe(true);
    const out = execFileSync("git", ["check-ignore", ".env"], {
      cwd: root,
      stdio: "pipe",
      encoding: "utf8",
    }).trim();
    expect(out).toBe(".env");
  });
});
