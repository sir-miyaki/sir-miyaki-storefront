// Kgosi — draw the pictures emails use, as PNG files under public/email.
//
// Mail apps such as Gmail don't show SVG or web fonts, so the email frame
// (lib/email/frame.ts) can't draw the seal or an icon the way the site does.
// This script draws them once, from the same seal (components/brand/KgosiSeal.tsx)
// and the same fonts as the site (Instrument Serif and JetBrains Mono inside
// the seal, the Material Symbols icon font), at three times their size in the
// approved email designs so they stay sharp:
//   - kgosi-seal.png: the seal, 40px wide in EM-plan-receipt -> 120px;
//   - attach_file.png: the attachment icon, 16px in #3A4740 -> 48px.
//
// Run it after changing the seal or the email icons:
//   node scripts/render-email-images.mjs
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = join(root, "public", "email");

/** The seal component's SVG, with React's attribute names turned into SVG's. */
export function sealSvg(componentSource) {
  const start = componentSource.indexOf("<svg");
  const end = componentSource.lastIndexOf("</svg>") + "</svg>".length;
  if (start < 0 || end < start) throw new Error("KgosiSeal.tsx: no <svg> found");
  const kebab = (name) => name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
  // The seal's default colours and its untinted gradient names, so the email
  // seal is the plain Kgosi seal.
  const constant = (name) => {
    const value = componentSource.match(new RegExp(`${name} = "(#[0-9A-Fa-f]{6})"`))?.[1];
    if (!value) throw new Error(`KgosiSeal.tsx: no ${name}`);
    return value;
  };
  const metal = constant("SEAL_METAL");
  const centre = constant("SEAL_CENTRE");
  const svg = componentSource
    .slice(start, end)
    .replace(" {...props}", "")
    .replace(/\{`url\(#\$\{id\("([a-z]+)"\)\}\)`\}/g, '"url(#kg-$1)"')
    .replace(/\{id\("([a-z]+)"\)\}/g, '"kg-$1"')
    .replace(/\{metal\}/g, `"${metal}"`)
    .replace(/\{centre\}/g, `"${centre}"`);
  if (/[{}]/.test(svg)) throw new Error("KgosiSeal.tsx: an expression the email seal cannot draw");
  return svg
    .replace(/\b(stopColor|stopOpacity|floodColor|floodOpacity|strokeOpacity|strokeWidth|textAnchor|fontFamily|fontSize|letterSpacing|fillOpacity)=/g, (_, n) => `${kebab(n)}=`)
    .replace(/ \/>/g, "/>");
}

/** An SVG drawing one Material Symbols icon by its ligature name. */
export function iconSvg(name, sizePx, color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${sizePx}" height="${sizePx}" viewBox="0 0 ${sizePx} ${sizePx}"><text x="0" y="${sizePx}" font-family="Material Symbols Outlined" font-size="${sizePx}" fill="${color}">${name}</text></svg>`;
}

/** The TrueType file Google Fonts serves for a family (old browsers get .ttf). */
async function ttf(cssUrl) {
  const css = await (await fetch(cssUrl, { headers: { "user-agent": "Mozilla/4.0" } })).text();
  const url = css.match(/src:\s*url\(([^)]+)\)\s*format\('truetype'\)/)?.[1];
  if (!url) throw new Error(`no TrueType font in ${cssUrl}`);
  return Buffer.from(await (await fetch(url)).arrayBuffer());
}

async function main() {
  const fontsDir = mkdtempSync(join(tmpdir(), "kgosi-email-fonts-"));
  writeFileSync(join(fontsDir, "InstrumentSerif.ttf"), await ttf("https://fonts.googleapis.com/css2?family=Instrument+Serif"));
  writeFileSync(join(fontsDir, "JetBrainsMono.ttf"), await ttf("https://fonts.googleapis.com/css2?family=JetBrains+Mono"));
  writeFileSync(
    join(fontsDir, "MaterialSymbols.ttf"),
    await ttf("https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@24,400,0,0&icon_names=attach_file"),
  );
  writeFileSync(
    join(fontsDir, "fonts.conf"),
    `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig><dir>${fontsDir}</dir><cachedir>${fontsDir}/cache</cachedir></fontconfig>`,
  );
  mkdirSync(OUT, { recursive: true });
  const seal = sealSvg(readFileSync(join(root, "components", "brand", "KgosiSeal.tsx"), "utf8"));
  // sharp reads the fonts through fontconfig, so it runs in a child process
  // that starts with FONTCONFIG_FILE pointing at the fonts above.
  const draw = `
    const sharp = require("sharp");
    const [seal, icon, out] = process.argv.slice(1);
    Promise.all([
      sharp(Buffer.from(seal), { density: 300 }).resize({ width: 120 }).png({ compressionLevel: 9 }).toFile(out + "/kgosi-seal.png"),
      sharp(Buffer.from(icon), { density: 72 }).png({ compressionLevel: 9 }).toFile(out + "/attach_file.png"),
    ]).then((r) => r.forEach((i) => console.log(i.width + "x" + i.height)));`;
  const out = execFileSync(process.execPath, ["-e", draw, seal, iconSvg("attach_file", 48, "#3A4740"), OUT], {
    cwd: root,
    env: { ...process.env, FONTCONFIG_FILE: join(fontsDir, "fonts.conf") },
  });
  process.stdout.write(`Saved public/email/kgosi-seal.png and attach_file.png (${out.toString().trim().split("\n").join(", ")})\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
