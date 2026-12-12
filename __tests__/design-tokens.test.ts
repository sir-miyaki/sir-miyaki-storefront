/**
 * Spec 0012 — Design system & app shell (Frontend), static layer.
 *
 * AC1: "Tokens match colors_and_type.css values; no hard-coded hex in components."
 * AC2: "Fonts + Material Symbols self-hosted and rendering" (source-level checks
 *       that next/font wires the three roles + a Material Symbols stylesheet).
 *
 * These are static assertions against app/globals.css, app/fonts.ts and the
 * components/** source. They prove the token CONTRACT (the spec's invariant),
 * not the implementation's incidental styling.
 */
import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

// Strip CSS block comments so selector prose in comments isn't matched.
const stripComments = (css: string) => css.replace(/\/\*[\s\S]*?\*\//g, "");

const DESIGN_CSS = stripComments(read("designs/colors_and_type.css"));
const GLOBALS = stripComments(read("app/globals.css"));

/** Extract the [data-theme="miyaki"] declaration block from a CSS source. */
function miyakiBlock(css: string): string {
  // Find the SELECTOR occurrence (followed by , or whitespace then {), not a
  // descendant rule like `[data-theme="miyaki"] h1 {`.
  const re = /\[data-theme="miyaki"\]\s*(,|\{)/g;
  const m = re.exec(css);
  expect(m, 'expected a [data-theme="miyaki"] selector').not.toBeNull();
  const start = (m as RegExpExecArray).index;
  expect(start, "expected a [data-theme=\"miyaki\"] selector").toBeGreaterThan(-1);
  const open = css.indexOf("{", start);
  // walk to the matching close brace
  let depth = 0;
  let i = open;
  for (; i < css.length; i++) {
    if (css[i] === "{") depth++;
    else if (css[i] === "}") {
      depth--;
      if (depth === 0) break;
    }
  }
  return css.slice(open + 1, i);
}

/** Pull `--token: value;` declarations out of a CSS block into a map. */
function tokenMap(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(block))) {
    out[m[1].trim()] = m[2].trim().replace(/\s+/g, " ");
  }
  return out;
}

describe("AC1 — globals.css mirrors the [data-theme=miyaki] token contract", () => {
  const designTokens = tokenMap(miyakiBlock(DESIGN_CSS));
  const appTokens = tokenMap(miyakiBlock(GLOBALS));

  // The locked palette + semantic + radius + status tokens that screens read.
  const CONTRACT_TOKENS = [
    // base palette
    "--ink-950", "--ink-900", "--ink-850", "--ink-800", "--ink-700",
    "--bone-50", "--bone-300", "--grey-500",
    "--crimson", "--crimson-bright", "--crimson-deep",
    // semantic
    "--primary", "--primary-hover", "--primary-active", "--accent",
    "--bg-page", "--bg-surface", "--bg-raised", "--bg-topbar", "--bg-sidebar", "--bg-footer",
    "--fg-display", "--fg-heading", "--fg-body", "--fg-muted", "--fg-secondary",
    "--fg-on-dark", "--fg-link", "--fg-on-primary",
    "--border-default", "--border-strong", "--border-focus", "--border-error",
    // status
    "--positive-600", "--warning-600", "--negative-600", "--info-600",
    // editorial type ramp overrides
    "--fs-h1", "--fs-h2", "--fs-display", "--fs-mega",
    "--tracking-display", "--tracking-heading", "--tracking-eyebrow",
    "--weight-bold", "--weight-black",
    // radii
    "--radius-xs", "--radius-sm", "--radius-md", "--radius-lg", "--radius-xl", "--radius-pill",
    // elevation
    "--shadow-1", "--shadow-2", "--shadow-3", "--focus-ring",
  ];

  it.each(CONTRACT_TOKENS)("token %s is present and equals the design value", (token) => {
    expect(appTokens[token], `${token} missing from globals.css miyaki block`).toBeDefined();
    expect(
      appTokens[token],
      `${token} mismatch — globals.css="${appTokens[token]}" vs colors_and_type.css="${designTokens[token]}"`,
    ).toBe(designTokens[token]);
  });

  it("spot-checks the load-bearing literal hex values", () => {
    expect(appTokens["--ink-950"]).toBe("#0d0d0d");
    expect(appTokens["--crimson"]).toBe("#b71c1c");
    expect(appTokens["--bone-50"]).toBe("#f5f5f5");
    expect(appTokens["--radius-md"]).toBe("2px");
  });

  it("includes both the miyaki and sirmiyaki theme selectors", () => {
    expect(GLOBALS).toMatch(/\[data-theme="miyaki"\]/);
    expect(GLOBALS).toMatch(/\[data-theme="sirmiyaki"\]/);
  });

  it("ships a prefers-reduced-motion global kill-switch", () => {
    expect(GLOBALS).toMatch(/@media\s*\(prefers-reduced-motion:\s*reduce\)/);
    const block = GLOBALS.slice(GLOBALS.indexOf("prefers-reduced-motion"));
    expect(block).toMatch(/transition-duration:\s*0\.01ms\s*!important/);
    expect(block).toMatch(/animation-duration:\s*0\.01ms\s*!important/);
  });
});

describe("AC1 — components consume only semantic tokens (no hard-coded hex)", () => {
  function collectFiles(dir: string): string[] {
    const abs = path.join(ROOT, dir);
    const out: string[] = [];
    for (const entry of fs.readdirSync(abs, { withFileTypes: true })) {
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...collectFiles(rel));
      else if (/\.(tsx?|css)$/.test(entry.name)) out.push(rel);
    }
    return out;
  }

  const componentFiles = [
    ...collectFiles("components/ui"),
    ...collectFiles("components/shell"),
  ];

  // Allow the documented crimson glow rgba() that mirrors the design's focus
  // ring / countdown halo (it is rgba, not a raw hex swatch). We only ban hex.
  const HEX_RE = /#[0-9a-fA-F]{3,8}\b/;

  it.each(componentFiles)("%s contains no hard-coded hex colour", (rel) => {
    const src = read(rel);
    const offending = src
      .split("\n")
      .map((line, i) => ({ line, n: i + 1 }))
      .filter(({ line }) => HEX_RE.test(line));
    expect(
      offending,
      `hard-coded hex in ${rel}: ${offending.map((o) => `L${o.n}:${o.line.trim()}`).join(" | ")}`,
    ).toEqual([]);
  });

  it("atoms style themselves via semantic tokens (or delegate to one that does)", () => {
    const atoms = collectFiles("components/ui").filter((f) => f.endsWith(".tsx"));
    for (const rel of atoms) {
      const src = read(rel);
      // An atom is compliant if it either reads var(--token) directly OR is a
      // pure composition that delegates styling to another atom (e.g. AddToCart
      // → SMButton). Either way it must never carry a raw hex (asserted above).
      const usesToken = /var\(--[a-z-]+/.test(src);
      const delegates = /from\s+["']\.\/\w+["']/.test(src) && /<SM|<Kicker|<Tag|<Price/.test(src);
      // Leaf primitives may be token-neutral (inherit via currentColor + a
      // globally-tokenised class, e.g. SMIcon → .material-symbols-outlined).
      const neutral = /currentColor/.test(src) || /material-symbols-outlined/.test(src);
      expect(
        usesToken || delegates || neutral,
        `${rel} must consume tokens, delegate to a token-styled atom, or be a token-neutral primitive`,
      ).toBe(true);
    }
  });
});

describe("AC2 — fonts + Material Symbols are self-hosted via next/font", () => {
  const FONTS = read("app/fonts.ts");

  it("wires the three locked type roles through next/font/google", () => {
    expect(FONTS).toMatch(/from\s+["']next\/font\/google["']/);
    expect(FONTS).toMatch(/Instrument_Serif/);
    expect(FONTS).toMatch(/Archivo/);
    expect(FONTS).toMatch(/JetBrains_Mono/);
  });

  it("exposes a --font-* CSS variable for each role", () => {
    expect(FONTS).toMatch(/--font-instrument-serif/);
    expect(FONTS).toMatch(/--font-archivo/);
    expect(FONTS).toMatch(/--font-jetbrains-mono/);
    expect(FONTS).toMatch(/fontVariables/);
  });

  it("exports a Material Symbols Outlined stylesheet href", () => {
    expect(FONTS).toMatch(/MATERIAL_SYMBOLS_HREF/);
    expect(FONTS).toMatch(/Material\+Symbols\+Outlined/);
  });

  it("globals.css maps the semantic --font-* roles to the next/font vars", () => {
    expect(GLOBALS).toMatch(/--font-display:\s*var\(--font-instrument-serif/);
    expect(GLOBALS).toMatch(/--font-sans:\s*var\(--font-archivo/);
    expect(GLOBALS).toMatch(/--font-mono:\s*var\(--font-jetbrains-mono/);
  });

  it("globals.css declares the .material-symbols-outlined glyph rules", () => {
    expect(GLOBALS).toMatch(/\.material-symbols-outlined\s*\{/);
    expect(GLOBALS).toMatch(/font-family:\s*['"]Material Symbols Outlined['"]/);
  });
});
