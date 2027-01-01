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

/** The patched default, in the minified and the plain form. */
const PATCHED = /progressiveChunkSize=void 0===[A-Za-z_$][\w$]*\?1\/0:|\? Infinity : progressiveChunkSize/;

/** Patches the renderers under root. Returns how many defaults it changed
 *  and how many renderer files already carry the patch. */
function run(root) {
  let total = 0;
  let patched = 0;
  for (const file of rendererFiles(root)) {
    const before = fs.readFileSync(file, "utf8");
    const { src, count } = before.includes("12800") ? patchSource(before) : { src: before, count: 0 };
    if (count > 0) {
      fs.writeFileSync(file, src);
      total += count;
    }
    if (PATCHED.test(src)) patched += 1;
  }
  return { total, patched };
}

function main(root) {
  const { total } = run(root);
  console.log(total > 0 ? `patch-next-stream: finished boundaries sent in place (${total} renderer defaults)` : "patch-next-stream: already patched");
  return total;
}

/** For the build: stop it when an upgraded Next no longer has the default,
 *  so the speed fix can't vanish without anyone seeing. */
function mainForBuild(root) {
  const { total, patched } = run(root);
  if (patched === 0) {
    console.error("patch-next-stream: no renderer has React's 12800-byte default or the patch. Next has changed: check progressiveChunkSize (Next 16 can pass it as an option) before building.");
    process.exit(1);
  }
  console.log(total > 0 ? `patch-next-stream: finished boundaries sent in place (${total} renderer defaults)` : "patch-next-stream: already patched");
  return total;
}

if (require.main === module) mainForBuild(process.cwd());

module.exports = { patchSource, rendererFiles, main, run };
