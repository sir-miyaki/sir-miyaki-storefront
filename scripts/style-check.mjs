#!/usr/bin/env node
// Enforces the parts of STYLE_RULES.md a machine can check. Fails the build when:
//  - a font other than the original three (and the Material Symbols icon font)
//    is loaded or named anywhere in app/, components/ or lib/;
//  - a "KGOSI" wordmark (text, or a wordmark class) appears in the UI code.
// Run: npm run style:check
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative, extname } from "node:path";
import { fileURLToPath } from "node:url";

export const ALLOWED_FONT_VARS = new Set([
  "--font-display", "--font-sans", "--font-mono", "--font-icons",
  "--font-instrument-serif", "--font-archivo", "--font-jetbrains-mono",
  "--sf-heading-font", "--sf-body-font",
]);
export const ALLOWED_FAMILIES = new Set([
  "instrument serif", "archivo", "jetbrains mono", "material symbols outlined", "material icons",
  // generic fallbacks only
  "georgia", "serif", "sans-serif", "system-ui", "ui-monospace", "monospace", "menlo", "consolas",
  "inherit", "initial", "unset",
]);
export const ALLOWED_GOOGLE_LOADERS = ["Instrument_Serif", "Archivo", "JetBrains_Mono"];

/** Problems with one font-family value, e.g. "var(--font-x), Georgia, serif". */
export function fontValueProblems(value) {
  const problems = [];
  let v = value.trim();
  // var(--name, fallback) → check the name, then the fallback.
  const varRe = /var\(\s*(--[\w-]+)\s*(?:,([^()]*(?:\([^()]*\))?[^()]*))?\)/g;
  for (const m of v.matchAll(varRe)) {
    if (!ALLOWED_FONT_VARS.has(m[1])) problems.push(`font variable ${m[1]}`);
    if (m[2]) problems.push(...fontValueProblems(m[2]));
  }
  v = v.replace(varRe, "");
  for (const raw of v.split(",")) {
    const name = raw.trim().replace(/^['"]|['"]$/g, "").trim().toLowerCase();
    if (!name || name === "!important") continue;
    if (!ALLOWED_FAMILIES.has(name)) problems.push(`font "${raw.trim()}"`);
  }
  return problems;
}

/** String literals of the expression starting at `i`, up to the first top-level , } or newline. */
export function fontExpressionLiterals(text, i) {
  const lits = [];
  let depth = 0;
  for (let j = i; j < text.length; j++) {
    const c = text[j];
    if (c === '"' || c === "'" || c === "`") {
      const end = text.indexOf(c, j + 1);
      if (end < 0) break;
      lits.push(text.slice(j + 1, end));
      j = end;
    } else if (c === "(" || c === "{") depth++;
    else if (c === ")" || c === "}") { if (depth === 0) break; depth--; }
    else if ((c === "," || c === "\n" || c === ";") && depth === 0) break;
    else if (c === " " && depth === 0 && lits.length && /^[A-Za-z]/.test(text.slice(j + 1))) break;
  }
  return lits;
}

/** Problems in one file's text. `file` is a repo-relative path. */
export function fileProblems(file, text) {
  const out = [];
  const where = (i) => `${file}:${text.slice(0, i).split("\n").length}`;
  const ext = extname(file);

  if (ext === ".css") {
    for (const m of text.matchAll(/font-family\s*:\s*([^;}]+)/g))
      for (const p of fontValueProblems(m[1])) out.push(`${where(m.index)} uses ${p}`);
    for (const m of text.matchAll(/@import[^;]*fonts?\b[^;]*;/gi))
      out.push(`${where(m.index)} imports a font stylesheet`);
    for (const m of text.matchAll(/@font-face/g)) out.push(`${where(m.index)} declares @font-face`);
  } else {
    // fontFamily: "..." in style objects (both sides of a ternary too) and
    // fontFamily="..." on SVG text.
    for (const m of text.matchAll(/fontFamily\s*[:=]\s*/g)) {
      for (const lit of fontExpressionLiterals(text, m.index + m[0].length))
        for (const p of fontValueProblems(lit)) out.push(`${where(m.index)} uses ${p}`);
    }
    // CSS-in-strings, e.g. "--sf-heading-font": "var(--font-archivo), system-ui"
    for (const m of text.matchAll(/["'](var\(--font-[\w-]+\)[^"']*)["']/g))
      for (const p of fontValueProblems(m[1])) out.push(`${where(m.index)} uses ${p}`);
    for (const m of text.matchAll(/from\s+["']next\/font\/(google|local)["']/g)) {
      if (m[1] === "local") { out.push(`${where(m.index)} loads a local font file`); continue; }
      if (file !== "app/fonts.ts") { out.push(`${where(m.index)} loads Google fonts outside app/fonts.ts`); continue; }
      const names = (text.slice(0, m.index).match(/import\s*\{([^}]*)\}\s*$/) || [, ""])[1]
        .split(",").map((s) => s.trim()).filter(Boolean);
      for (const n of names) if (!ALLOWED_GOOGLE_LOADERS.includes(n)) out.push(`${where(m.index)} loads font ${n}`);
    }
    for (const m of text.matchAll(/fonts\.googleapis\.com\/css2?\?family=([\w+]+)/g))
      if (m[1] !== "Material+Symbols+Outlined") out.push(`${where(m.index)} links font ${m[1]}`);
    // Wordmark: no KGOSI text node, string or wordmark class. The seal itself
    // (components/brand/KgosiSeal.tsx) engraves the name inside the medallion;
    // that is the logo, not a word beside it.
    const isSeal = file === "components/brand/KgosiSeal.tsx";
    if (!isSeal) for (const m of text.matchAll(/>\s*KGOSI\s*</g)) out.push(`${where(m.index)} shows a KGOSI wordmark`);
    for (const m of text.matchAll(/(["'`])KGOSI\1/g)) out.push(`${where(m.index)} has a KGOSI wordmark string`);
    for (const m of text.matchAll(/\b(styles\.wordmark|className=["'][^"']*\bwordmark\b)/g))
      out.push(`${where(m.index)} uses a wordmark class`);
  }
  if (ext === ".css")
    for (const m of text.matchAll(/\.wordmark\b/g)) out.push(`${where(m.index)} styles a wordmark`);
  return out;
}

/** Files allowed to pick an icon with an expression; their names must still be listed. */
export const ICON_EXPRESSION_FILES = new Set([
  "components/ui/SMButton.tsx",
  "components/storefront/OrderPanel.tsx",
  "components/marketing/Sections.tsx",
  "app/contact/page.tsx",
  "app/about/LegacyAbout.tsx",
  "components/platform/AppFrame.tsx",
  "app/dashboard/[slug]/more/MoreList.tsx",
  "app/dashboard/[slug]/_overview/FirstVisit.tsx",
  // The device icons (smartphone, tablet, laptop) come from lib/dashboard/security-text.ts.
  "app/dashboard/[slug]/settings/security/ui.tsx",
  "app/dashboard/[slug]/settings/payments/page.tsx",
  "components/owner/ResultList.tsx",
  "app/dashboard/[slug]/_overview/FiguresOverview.tsx",
  // Aisle and category icons come from lib/dashboard/aisle-words.ts (GROUP_ICONS).
  "app/dashboard/[slug]/products/aisles/AisleList.tsx",
  "app/dashboard/[slug]/products/aisles/AisleForm.tsx",
]);

/** The icon names listed in app/fonts.ts (ICON_NAMES, or another list such as STORE_ICON_NAMES). */
export function listedIcons(fontsText, listName = "ICON_NAMES") {
  const m = fontsText.match(new RegExp(`\\b${listName}\\s*=\\s*\\[([\\s\\S]*?)\\]`));
  return new Set(m ? [...m[1].matchAll(/"([a-z0-9_]+)"/g)].map((x) => x[1]) : []);
}

/** Icons a file uses that the icon font would not load. */
export function iconProblems(file, text, icons, listName = "ICON_NAMES") {
  if (extname(file) === ".css" || file === "app/fonts.ts") return [];
  const out = [];
  const where = (i) => `${file}:${text.slice(0, i).split("\n").length}`;
  const used = [];
  const lits = (s, at) => { for (const l of s.matchAll(/(!==?|===?)?\s*"([a-z0-9_]+)"/g)) if (!l[1]) used.push([l[2], at]); };
  for (const m of text.matchAll(/<SMIcon\b[^>]*?\bname="([a-z0-9_]+)"/g)) used.push([m[1], m.index]);
  for (const m of text.matchAll(/\bicon(?:After|Before)?=\{([^}]*)\}/g)) lits(m[1], m.index);
  for (const m of text.matchAll(/\bicon(?:After|Before)?="([a-z0-9_]+)"/g)) used.push([m[1], m.index]);
  for (const m of text.matchAll(/\bicon:\s*"([a-z0-9_]+)"/g)) used.push([m[1], m.index]);
  for (const m of text.matchAll(/material-symbols-outlined[^>]*>([^<]*)</g)) {
    const inner = m[1].trim();
    if (/^[a-z0-9_]+$/.test(inner)) used.push([inner, m.index]);
    else lits(inner, m.index);
  }
  let byVariable = false;
  for (const m of text.matchAll(/<SMIcon\b[^>]*?\bname=\{([^}]*)\}/g)) {
    if (/"[a-z0-9_]+"/.test(m[1])) lits(m[1], m.index);
    else byVariable = true;
  }
  if (byVariable) {
    if (!ICON_EXPRESSION_FILES.has(file)) out.push(`${file} picks an icon with a variable; list the file in ICON_EXPRESSION_FILES and its icons in app/fonts.ts`);
    for (const m of text.matchAll(/\[\s*"([a-z0-9_]+)"\s*,/g)) used.push([m[1], m.index]);
  }
  for (const [name, at] of used) if (!icons.has(name)) out.push(`${where(at)} uses icon "${name}", which is not in ${listName} (app/fonts.ts)`);
  return out;
}

/**
 * The icon font the site serves (public/fonts, saved by
 * scripts/fetch-icon-font.mjs) must be Google's file for exactly the icons in
 * ICON_NAMES. `files` holds the saved manifest, stylesheet and font file.
 */
export function savedIconFontProblems(icons, files, base = "material-symbols-outlined", listName = "ICON_NAMES") {
  const FIX = "run node scripts/fetch-icon-font.mjs";
  const at = `public/fonts/${base}`;
  if (!files.manifest || !files.css || !files.font) return [`public/fonts is missing the icon font ${base}; ${FIX}`];
  const out = [];
  let manifest;
  try { manifest = JSON.parse(files.manifest); } catch { return [`${at}.json is not valid JSON; ${FIX}`]; }
  const saved = Array.isArray(manifest.iconNames) ? manifest.iconNames : [];
  if (saved.join(",") !== [...icons].join(",")) out.push(`the saved icon font ${base} has other icons than ${listName} (app/fonts.ts); ${FIX}`);
  if (createHash("sha256").update(files.font).digest("hex") !== manifest.sha256)
    out.push(`${at}.woff2 is not the file Google sent; ${FIX}`);
  if (!files.css.includes(`src: url(/fonts/${base}.woff2) format('woff2')`))
    out.push(`${at}.css must load the font from /fonts/${base}.woff2`);
  if (!/font-display:\s*block/.test(files.css))
    out.push(`${at}.css must keep font-display: block, so icon names never show as words`);
  if (!/font-family:\s*'Material Symbols Outlined'/.test(files.css))
    out.push(`${at}.css must keep the family 'Material Symbols Outlined', so every page draws the same icons`);
  return out;
}

/**
 * STORE_ICON_NAMES (the store pages' smaller icon font) must be in Google's
 * alphabetical order, and only hold icons the full font has too.
 */
export function storeListProblems(icons, storeIcons) {
  const out = [];
  const list = [...storeIcons];
  if (list.join(",") !== [...list].sort().join(",")) out.push("STORE_ICON_NAMES (app/fonts.ts) must be in alphabetical order");
  for (const n of list) if (!icons.has(n)) out.push(`STORE_ICON_NAMES has "${n}", which is not in ICON_NAMES (app/fonts.ts)`);
  return out;
}

/** Where a store page's own files start: everything a store page can render. */
export const STORE_PAGE_ROOTS = ["app/[store]", "app/layout.tsx", "app/not-found.tsx", "app/error.tsx", "app/global-error.tsx"];
const CODE_EXTS = [".tsx", ".ts", ".jsx", ".js", ".mjs"];

function resolveImport(root, from, spec) {
  let base;
  if (spec.startsWith("@/")) base = join(root, spec.slice(2));
  else if (spec.startsWith(".")) base = join(dirname(from), spec);
  else return null;
  for (const c of [base, ...CODE_EXTS.map((e) => base + e), ...CODE_EXTS.map((e) => join(base, "index" + e))]) {
    try { if (statSync(c).isFile()) return c; } catch { /* not this one */ }
  }
  return null;
}

/**
 * Every code file a store page can render: the files under app/[store], the
 * root layout, not-found and error pages, and every file they import (through
 * @/ and relative imports), so the shared shopper parts (components/storefront,
 * components/shell, components/ui, app/cart, app/product, lib) count too.
 * Paths are relative to root, with forward slashes.
 */
export function storePageFiles(root) {
  const seen = new Set();
  const queue = [];
  for (const r of STORE_PAGE_ROOTS) {
    const p = join(root, r);
    let st;
    try { st = statSync(p); } catch { continue; }
    if (st.isDirectory()) { for (const f of walkDir(p)) if (CODE_EXTS.includes(extname(f))) queue.push(f); }
    else queue.push(p);
  }
  while (queue.length) {
    const f = queue.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    const text = readFileSync(f, "utf8");
    for (const m of text.matchAll(/(?:import|export)\s[^;]*?from\s+["']([^"']+)["']|import\s+["']([^"']+)["']|import\(\s*["']([^"']+)["']\s*\)/g)) {
      const r = resolveImport(root, f, m[1] ?? m[2] ?? m[3]);
      if (r) queue.push(r);
    }
  }
  return [...seen].map((p) => relative(root, p).split("\\").join("/")).sort();
}

/** Icons a store page can show that the store pages' smaller font would not load. */
export function storeIconProblems(root, storeIcons) {
  const out = [];
  for (const file of storePageFiles(root)) {
    if (/\.test\.[jt]sx?$/.test(file)) continue;
    for (const p of iconProblems(file, readFileSync(join(root, file), "utf8"), storeIcons, "STORE_ICON_NAMES"))
      if (p.includes("STORE_ICON_NAMES")) out.push(`${p}, which store pages load`);
  }
  return out;
}

function readOrNull(p, enc) {
  try { return readFileSync(p, enc); } catch { return null; }
}

const ROOTS = ["app", "components", "lib", "emails"];
const EXTS = new Set([".css", ".ts", ".tsx", ".js", ".jsx", ".mjs"]);

function* walkDir(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walkDir(p);
    else yield p;
  }
}

function* walk(dir) {
  let entries;
  try { entries = readdirSync(dir); } catch { return; }
  for (const name of entries) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (EXTS.has(extname(p)) && !/\.test\.[jt]sx?$/.test(p)) yield p;
  }
}

export function checkRepo(root) {
  const problems = [];
  let fonts = "";
  try { fonts = readFileSync(join(root, "app", "fonts.ts"), "utf8"); } catch { /* no fonts file */ }
  const icons = listedIcons(fonts);
  for (const r of ROOTS)
    for (const p of walk(join(root, r))) {
      const file = relative(root, p).split("\\").join("/");
      const text = readFileSync(p, "utf8");
      problems.push(...fileProblems(file, text), ...iconProblems(file, text, icons));
    }
  if (fonts) {
    const dir = join(root, "public", "fonts");
    const saved = (base) => ({
      manifest: readOrNull(join(dir, `${base}.json`), "utf8"),
      css: readOrNull(join(dir, `${base}.css`), "utf8"),
      font: readOrNull(join(dir, `${base}.woff2`)),
    });
    problems.push(...savedIconFontProblems(icons, saved("material-symbols-outlined")));
    const storeIcons = listedIcons(fonts, "STORE_ICON_NAMES");
    problems.push(
      ...storeListProblems(icons, storeIcons),
      ...storeIconProblems(root, storeIcons),
      ...savedIconFontProblems(storeIcons, saved("material-symbols-outlined-store"), "material-symbols-outlined-store", "STORE_ICON_NAMES"),
    );
  }
  return problems;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const root = join(fileURLToPath(import.meta.url), "..", "..");
  const problems = checkRepo(root);
  if (problems.length) {
    console.error("Style rules broken (see STYLE_RULES.md):\n" + problems.map((p) => "  - " + p).join("\n"));
    process.exit(1);
  }
  console.log("Style rules: only the original fonts, seal only, no wordmark. OK");
}
