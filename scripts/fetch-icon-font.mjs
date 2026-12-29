// Kgosi — download the Material Symbols icon font so the site serves it itself.
//
// The icon font used to load from Google Fonts on every page view: a stylesheet
// from fonts.googleapis.com that held up the first paint, then the font file
// from fonts.gstatic.com. On a phone those two extra connections cost about
// half a second before anything showed. This script asks Google once for the
// exact same font (only the icons in ICON_NAMES, same weights and axes) and
// saves it under public/fonts, so the browser gets it from our own server.
// The icons look exactly as before: it is the same file Google sent.
//
// It saves two copies of the same font: material-symbols-outlined (every icon
// in ICON_NAMES, for the Kgosi site, sign-up, the dashboard and the CRM) and
// material-symbols-outlined-store (only STORE_ICON_NAMES, for a store's own
// pages, so a shopper's phone downloads far less before the hero can paint).
//
// Run it after changing ICON_NAMES or STORE_ICON_NAMES in app/fonts.ts:
//   node scripts/fetch-icon-font.mjs
// `npm run style:check` fails while the saved font is out of date.

import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(root, "public", "fonts");
/** The two saved fonts: the full set, and the store pages' smaller copy. */
export const ICON_FONTS = [
  { list: "ICON_NAMES", base: "material-symbols-outlined" },
  { list: "STORE_ICON_NAMES", base: "material-symbols-outlined-store" },
];

/** Reads an icon list (ICON_NAMES by default) and the Google stylesheet address from app/fonts.ts. */
export function iconFontSource(fontsTs, listName = "ICON_NAMES") {
  const list = fontsTs.match(new RegExp(`export const ${listName} = \\[([\\s\\S]*?)\\] as const;`));
  const base = fontsTs.match(/export const MATERIAL_SYMBOLS_SOURCE =\s*"([^"]+)"/);
  if (!list || !base) throw new Error(`app/fonts.ts: ${listName} or MATERIAL_SYMBOLS_SOURCE not found`);
  const names = [...list[1].matchAll(/"([a-z0-9_]+)"/g)].map((m) => m[1]);
  return { names, url: `${base[1]}&icon_names=${names.join(",")}&display=block` };
}

/** Google's stylesheet with the font address pointed at our own copy. */
export function localStylesheet(googleCss, fontPath) {
  const urls = [...googleCss.matchAll(/src:\s*url\(([^)]+)\)\s*format\('woff2'\)/g)];
  if (urls.length !== 1) throw new Error(`expected one woff2 font in Google's stylesheet, found ${urls.length}`);
  return { fontUrl: urls[0][1], css: googleCss.replace(urls[0][1], fontPath) };
}

async function saveFont(fontsTs, { list, base }, headers) {
  const { names, url } = iconFontSource(fontsTs, list);
  const fontFile = `${base}.woff2`;
  const cssRes = await fetch(url, { headers });
  if (!cssRes.ok) throw new Error(`Google stylesheet: HTTP ${cssRes.status}`);
  const { fontUrl, css } = localStylesheet(await cssRes.text(), `/fonts/${fontFile}`);
  const fontRes = await fetch(fontUrl, { headers });
  if (!fontRes.ok) throw new Error(`Google font file: HTTP ${fontRes.status}`);
  const font = Buffer.from(await fontRes.arrayBuffer());
  if (font.subarray(0, 4).toString("latin1") !== "wOF2") throw new Error("Google did not send a WOFF2 font");

  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, fontFile), font);
  writeFileSync(join(OUT, `${base}.css`), css);
  const sha256 = createHash("sha256").update(font).digest("hex");
  writeFileSync(join(OUT, `${base}.json`), `${JSON.stringify({ source: url, iconNames: names, sha256 }, null, 2)}\n`);
  console.log(`Saved ${fontFile} (${font.length} bytes, ${names.length} icons)`);
}

async function main() {
  const fontsTs = readFileSync(join(root, "app", "fonts.ts"), "utf8");
  // Google picks the font format from the browser; this asks as a current Chrome
  // does, which gets WOFF2 (the format every browser the site supports reads).
  const headers = {
    "user-agent":
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  };
  for (const f of ICON_FONTS) await saveFont(fontsTs, f, headers);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
