// The build-time patch that keeps a finished page in one piece (scripts/patch-next-stream.cjs),
// and the React behaviour behind it: a finished Suspense boundary past 12.8 KB
// is sent hidden behind its loading outline and swapped in by a throttled script.
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement, Suspense } from "react";
import { renderToReadableStream } from "react-dom/server";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);
const { patchSource, rendererFiles, main, run } = require("../scripts/patch-next-stream.cjs") as {
  patchSource: (src: string) => { src: string; count: number };
  rendererFiles: (root: string) => string[];
  main: (root: string) => number;
  run: (root: string) => { total: number; patched: number };
};

async function html(options?: { progressiveChunkSize?: number }) {
  // About 17 KB of finished content behind a loading outline, like a store's product page.
  const page = createElement("main", null, createElement("img", { src: "/hero.jpg", alt: "" }), "x".repeat(17_000));
  const tree = createElement("body", null, createElement(Suspense, { fallback: createElement("p", null, "loading") }, page));
  const stream = await renderToReadableStream(createElement("html", null, tree), options);
  await stream.allReady;
  return new Response(stream).text();
}

describe("finished boundaries and the first paint", () => {
  it("React's default sends a large finished page hidden behind its outline", async () => {
    const out = await html();
    expect(out).toContain("loading");
    expect(out).toMatch(/<div hidden id="S:0">/);
    expect(out).toContain('$RC("B:0","S:0")');
  });

  it("with no chunk limit the same page goes out in place, with no outline and no swap", async () => {
    const out = await html({ progressiveChunkSize: Infinity });
    expect(out).not.toContain("loading");
    expect(out).not.toContain("$RC(");
    expect(out.indexOf('src="/hero.jpg"')).toBeGreaterThan(0);
  });
});

describe("patch-next-stream", () => {
  it("changes the minified and the plain default, whatever the variable is called", () => {
    const src = "a.progressiveChunkSize=void 0===n?12800:n;b.progressiveChunkSize=void 0===t?12800:t;\nthis.progressiveChunkSize =\n    void 0 === progressiveChunkSize ? 12800 : progressiveChunkSize;";
    const { src: out, count } = patchSource(src);
    expect(count).toBe(3);
    expect(out).not.toContain("12800");
    expect(out).toContain("progressiveChunkSize=void 0===n?1/0:n");
    expect(out).toContain("progressiveChunkSize=void 0===t?1/0:t");
    expect(out).toContain("void 0 === progressiveChunkSize ? Infinity : progressiveChunkSize");
  });

  it("leaves other code and an already patched file alone", () => {
    expect(patchSource("const x = 12800;").count).toBe(0);
    const once = patchSource("progressiveChunkSize=void 0===n?12800:n").src;
    expect(patchSource(once)).toEqual({ src: once, count: 0 });
  });

  it("patches the renderers in a Next install and is safe to run twice", () => {
    const root = mkdtempSync(join(tmpdir(), "patch-stream-"));
    const dir = join(root, "node_modules/next/dist/compiled/next-server");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "app-page.runtime.prod.js"), "x.progressiveChunkSize=void 0===n?12800:n");
    writeFileSync(join(dir, "other.js"), "progressiveChunkSize=void 0===n?12800:n");
    expect(rendererFiles(root)).toEqual([join(dir, "app-page.runtime.prod.js")]);
    expect(main(root)).toBe(1);
    expect(readFileSync(join(dir, "app-page.runtime.prod.js"), "utf8")).toBe("x.progressiveChunkSize=void 0===n?1/0:n");
    expect(readFileSync(join(dir, "other.js"), "utf8")).toContain("12800");
    expect(main(root)).toBe(0);
    expect(main(join(root, "missing"))).toBe(0);
    expect(run(root)).toEqual({ total: 0, patched: 1 });
    expect(run(join(root, "missing"))).toEqual({ total: 0, patched: 0 });
  });

  it("stops the build when Next no longer has the default or the patch", () => {
    const root = mkdtempSync(join(tmpdir(), "patch-stream-none-"));
    const dir = join(root, "node_modules/next/dist/compiled/next-server");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "app-page.runtime.prod.js"), "x.somethingElse=1");
    const r = spawnSync(process.execPath, [join(process.cwd(), "scripts/patch-next-stream.cjs")], { cwd: root, encoding: "utf8" });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("Next has changed");
    const ok = spawnSync(process.execPath, [join(process.cwd(), "scripts/patch-next-stream.cjs")], { cwd: process.cwd(), encoding: "utf8" });
    expect(ok.status).toBe(0);
  });

  it("the installed Next's page renderer has no chunk limit once patched", () => {
    main(process.cwd());
    const prod = rendererFiles(process.cwd()).find((f) => f.endsWith("app-page.runtime.prod.js"));
    expect(prod).toBeDefined();
    expect(readFileSync(prod!, "utf8")).toMatch(/progressiveChunkSize=void 0===\w+\?1\/0:\w+/);
  });
});
