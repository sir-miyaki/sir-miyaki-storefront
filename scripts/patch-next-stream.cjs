// Build-time patch for React 19.2+ server rendering inside Next 15.5.x.
//
// React's server renderer moves a finished Suspense boundary out of the first
// HTML chunk when the chunk passes 12.8 KB ("progressive chunk size"). The
// moved content is sent hidden and swapped in by a script, and since React
// 19.2 that swap waits for a throttle: at least 300 ms after the loading
// outline first paints (or until 2.3 s after navigation start). A store's
// product page and home page have a loading outline (loading.tsx) and about
// 17 KB of finished content behind it, so the phone drew the outline first
// and the main photo only after the throttle: the speed check's LCP sat
// 300-400 ms over first paint (3.1 s against a 3 s budget, 1 Jan).
//
// Next 15.5 gives no way to pass React's progressiveChunkSize option, so this
// sets React's default to "no limit" in Next's bundled renderers: a boundary
// whose content is ready when the page is sent goes out in place, as one
// document, with nothing hidden and no swap. A boundary still waiting on data
// streams as before, so the loading outline still shows when it should.
//
// Run before `next build` (package.json's build script does this). It changes
// nothing once the renderers no longer contain the old default.

const fs = require("node:fs");
const path = require("node:path");

/** The minified and the plain form of React's default. */
const FORMS = [
  ["progressiveChunkSize=void 0===n?12800:n", "progressiveChunkSize=void 0===n?1/0:n"],
  ["void 0 === progressiveChunkSize ? 12800 : progressiveChunkSize", "void 0 === progressiveChunkSize ? Infinity : progressiveChunkSize"],
];

/** Returns the patched source and how many defaults it changed. */
function patchSource(src) {
  let out = src;
  let count = 0;
  for (const [from, to] of FORMS) {
    const parts = out.split(from);
    count += parts.length - 1;
    out = parts.join(to);
  }
  // The minified variable name can differ between bundles.
  out = out.replace(/progressiveChunkSize=void 0===([A-Za-z_$][\w$]*)\?12800:\1/g, (_m, v) => {
    count += 1;
    return `progressiveChunkSize=void 0===${v}?1/0:${v}`;
  });
  return { src: out, count };
}

/** Bundled server renderers of the installed Next. */
function rendererFiles(root) {
  const dirs = ["node_modules/next/dist/compiled/next-server", "node_modules/next/dist/compiled/react-dom/cjs", "node_modules/next/dist/compiled/react-dom-experimental/cjs"];
  const files = [];
  for (const d of dirs) {
    const dir = path.join(root, d);
    if (!fs.existsSync(dir)) continue;
    for (const f of fs.readdirSync(dir)) if (f.endsWith(".js") && (f.startsWith("app-page") || f.startsWith("react-dom-server"))) files.push(path.join(dir, f));
  }
  return files;
}

function main(root) {
  let total = 0;
  for (const file of rendererFiles(root)) {
    const before = fs.readFileSync(file, "utf8");
    if (!before.includes("12800")) continue;
    const { src, count } = patchSource(before);
    if (count > 0) {
      fs.writeFileSync(file, src);
      total += count;
    }
  }
  console.log(total > 0 ? `patch-next-stream: finished boundaries sent in place (${total} renderer defaults)` : "patch-next-stream: nothing to patch");
  return total;
}

if (require.main === module) main(process.cwd());

module.exports = { patchSource, rendererFiles, main };
