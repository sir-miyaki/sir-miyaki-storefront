// Kgosi — download the fonts that the PDF invoices and receipts embed.
//
// A PDF carries its own fonts: lib/documents/pdf.ts embeds these files so the
// page looks the same on every phone and computer. They are the site's own
// three fonts (STYLE_RULES.md), as static TrueType files from Google Fonts:
// Instrument Serif 400, Archivo 400 and 600, JetBrains Mono 400, 500 and 600. The
// verified icon comes from the site's own icon font (public/fonts), and the
// seal from public/email/kgosi-seal.png, so neither is fetched here.
//
// Each family's licence (SIL Open Font License 1.1) is saved next to its
// files, as the licence asks, and a manifest records where each file came
// from and its SHA-256, so a test can tell the files were not changed.
//
// Run it only to refresh the files (they are committed):
//   node scripts/fetch-pdf-fonts.mjs

import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const OUT = join(root, "lib", "documents", "fonts");

/** The files the PDFs need: family and weight as Google names them, and the saved name. */
export const PDF_FONTS = [
  { family: "Instrument Serif", weight: 400, file: "InstrumentSerif-Regular.ttf" },
  { family: "Archivo", weight: 400, file: "Archivo-Regular.ttf" },
  { family: "Archivo", weight: 600, file: "Archivo-SemiBold.ttf" },
  { family: "JetBrains Mono", weight: 400, file: "JetBrainsMono-Regular.ttf" },
  { family: "JetBrains Mono", weight: 500, file: "JetBrainsMono-Medium.ttf" },
  { family: "JetBrains Mono", weight: 600, file: "JetBrainsMono-SemiBold.ttf" },
];

/** Each family's licence in Google's own fonts repository. */
export const LICENCES = [
  { family: "Instrument Serif", url: "https://raw.githubusercontent.com/google/fonts/main/ofl/instrumentserif/OFL.txt", file: "OFL-InstrumentSerif.txt" },
  { family: "Archivo", url: "https://raw.githubusercontent.com/google/fonts/main/ofl/archivo/OFL.txt", file: "OFL-Archivo.txt" },
  { family: "JetBrains Mono", url: "https://raw.githubusercontent.com/google/fonts/main/ofl/jetbrainsmono/OFL.txt", file: "OFL-JetBrainsMono.txt" },
];

export const STYLESHEET_URL =
  "https://fonts.googleapis.com/css2?family=Archivo:wght@400;600&family=Instrument+Serif&family=JetBrains+Mono:wght@400;500;600";

/** The TrueType address of each family and weight in Google's stylesheet. */
export function fontUrls(css) {
  const out = new Map();
  for (const block of css.matchAll(/@font-face\s*\{([^}]*)\}/g)) {
    const family = block[1].match(/font-family:\s*'([^']+)'/)?.[1];
    const weight = block[1].match(/font-weight:\s*(\d+)/)?.[1];
    const url = block[1].match(/src:\s*url\((https:\/\/fonts\.gstatic\.com\/[^)]+\.ttf)\)\s*format\('truetype'\)/)?.[1];
    if (family && weight && url) out.set(`${family}:${weight}`, url);
  }
  return out;
}

async function get(url, headers) {
  const res = await fetch(url, { headers });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function main() {
  // Google picks the file format from the browser; an old browser's name gets
  // plain TrueType, which every PDF reader understands.
  const headers = { "user-agent": "Mozilla/4.0" };
  const urls = fontUrls((await get(STYLESHEET_URL, headers)).toString("utf8"));
  mkdirSync(OUT, { recursive: true });
  const files = [];
  for (const f of PDF_FONTS) {
    const url = urls.get(`${f.family}:${f.weight}`);
    if (!url) throw new Error(`Google's stylesheet has no TrueType file for ${f.family} ${f.weight}`);
    const font = await get(url, headers);
    // TrueType files start with version 1.0 (00 01 00 00).
    if (font.readUInt32BE(0) !== 0x00010000) throw new Error(`${f.family} ${f.weight}: not a TrueType file`);
    writeFileSync(join(OUT, f.file), font);
    files.push({ ...f, source: url, sha256: createHash("sha256").update(font).digest("hex") });
    console.log(`Saved ${f.file} (${font.length} bytes)`);
  }
  for (const l of LICENCES) {
    const text = await get(l.url, {});
    if (!/SIL OPEN FONT LICENSE/i.test(text.toString("utf8"))) throw new Error(`${l.family}: the licence is not the Open Font License`);
    writeFileSync(join(OUT, l.file), text);
    files.push({ family: l.family, file: l.file, source: l.url, sha256: createHash("sha256").update(text).digest("hex") });
    console.log(`Saved ${l.file}`);
  }
  writeFileSync(join(OUT, "fonts.json"), `${JSON.stringify({ stylesheet: STYLESHEET_URL, files }, null, 2)}\n`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  main().catch((err) => {
    console.error(err.message);
    process.exit(1);
  });
}
