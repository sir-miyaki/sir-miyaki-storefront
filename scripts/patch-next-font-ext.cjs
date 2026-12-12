// Build-time patch for next/font/google on Next 15.5.x.
//
// Google Fonts sometimes answers with font file URLs that have no extension
// (https://fonts.gstatic.com/l/font?kit=...). Next 15.5's loader reads the file
// type from the URL's extension only, so `next build` crashes with
// "TypeError: Cannot read properties of null (reading '1')" in app/fonts.ts.
// Next 16 fixed this by falling back to the CSS format hint, then WOFF2 (the
// format Google serves to Next's Chrome user agent). This applies the same
// fallback to the installed Next until the project moves to Next 16, and does
// nothing once the loader no longer contains the old line.
//
// Run before `next build` (the Dockerfile does this).

const fs = require("node:fs");
const path = require("node:path");

const loader = path.join(
  process.cwd(),
  "node_modules/next/dist/compiled/@next/font/dist/google/loader.js",
);
const OLD = "const ext = /\\.(woff|woff2|eot|ttf|otf)$/.exec(googleFontFileUrl)[1];";
const NEW =
  "const ext = (/\\.(woff|woff2|eot|ttf|otf)$/.exec(googleFontFileUrl.split(/[?#]/, 1)[0]) || [, 'woff2'])[1];";

if (!fs.existsSync(loader)) {
  console.log("patch-next-font-ext: next/font loader not found, nothing to do");
  process.exit(0);
}
const src = fs.readFileSync(loader, "utf8");
if (src.includes(NEW)) {
  console.log("patch-next-font-ext: already patched");
} else if (src.includes(OLD)) {
  fs.writeFileSync(loader, src.replace(OLD, NEW));
  console.log("patch-next-font-ext: patched next/font/google extension check");
} else {
  console.log("patch-next-font-ext: loader has changed (newer Next?), left as is");
}
