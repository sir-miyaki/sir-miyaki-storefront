// The build check behind STYLE_RULES.md: only the original fonts, seal only.
import { describe, expect, it } from "vitest";
import {
  checkRepo,
  fileProblems,
  fontValueProblems,
  fontExpressionLiterals,
  iconProblems,
  listedIcons,
  savedIconFontProblems,
} from "../scripts/style-check.mjs";
import { iconFontSource, localStylesheet } from "../scripts/fetch-icon-font.mjs";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ICON_NAMES, MATERIAL_SYMBOLS_HREF, MATERIAL_SYMBOLS_SOURCE } from "../app/fonts";

describe("style rules check", () => {
  it("passes on this repository", () => {
    expect(checkRepo(process.cwd())).toEqual([]);
  });

  it("accepts the original font variables and families", () => {
    expect(fontValueProblems("var(--font-display)")).toEqual([]);
    expect(fontValueProblems("var(--font-instrument-serif, 'Instrument Serif'), Georgia, serif")).toEqual([]);
    expect(fontValueProblems("'Material Symbols Outlined'")).toEqual([]);
    expect(fontValueProblems("var(--sf-heading-font)")).toEqual([]);
  });

  it("rejects any other font", () => {
    expect(fontValueProblems("Inter, sans-serif")).toEqual(['font "Inter"']);
    expect(fontValueProblems("var(--font-playfair)")).toEqual(["font variable --font-playfair"]);
    expect(fontValueProblems("var(--font-sans, Poppins)")).toEqual(['font "Poppins"']);
  });

  it("finds bad fonts in CSS, style objects, SVG and loaders", () => {
    expect(fileProblems("a.css", ".x { font-family: 'Roboto', sans-serif; }")).toHaveLength(1);
    expect(fileProblems("a.css", "@import url('https://fonts.googleapis.com/css2?family=Inter');")).toHaveLength(1);
    expect(fileProblems("a.css", "@font-face { src: url(x.woff2) }")).toHaveLength(1);
    expect(fileProblems("a.tsx", 'const s = { fontFamily: "Lato", color: "var(--fg-body)" };')).toEqual([
      'a.tsx:1 uses font "Lato"',
    ]);
    expect(fileProblems("a.tsx", 'const s = { fontFamily: "var(--font-sans)", color: "var(--fg-body)" };')).toEqual([]);
    expect(fileProblems("a.tsx", 'const s = { fontFamily: on ? "var(--font-display)" : "Lato" };')).toHaveLength(1);
    expect(fileProblems("a.tsx", '<text fontFamily="Comic Sans MS">x</text>')).toHaveLength(1);
    expect(fileProblems("a.tsx", 'import { Inter } from "next/font/google";')).toHaveLength(1);
    expect(fileProblems("app/fonts.ts", 'import { Archivo, Inter } from "next/font/google";')).toEqual([
      "app/fonts.ts:1 loads font Inter",
    ]);
    expect(fileProblems("a.tsx", 'import x from "next/font/local";')).toHaveLength(1);
    expect(fileProblems("a.tsx", 'href="https://fonts.googleapis.com/css2?family=Inter"')).toHaveLength(1);
  });

  it("finds a KGOSI wordmark beside the logo", () => {
    expect(fileProblems("a.tsx", "<span>KGOSI</span>")).toHaveLength(1);
    expect(fileProblems("a.tsx", 'const name = "KGOSI";')).toHaveLength(1);
    expect(fileProblems("a.tsx", "<span className={styles.wordmark}>x</span>")).toHaveLength(1);
    expect(fileProblems("a.css", ".wordmark { letter-spacing: 4px }")).toHaveLength(1);
    expect(fileProblems("a.tsx", "<span>Kgosi</span>")).toEqual([]);
    // The seal engraves the name inside the medallion: that is the logo itself.
    expect(fileProblems("components/brand/KgosiSeal.tsx", "<text>KGOSI</text>")).toEqual([]);
  });

  it("stops reading a font value at the end of the property", () => {
    expect(fontExpressionLiterals('"var(--font-mono)", color: "red" }', 0)).toEqual(["var(--font-mono)"]);
  });

  it("loads only the listed icons, in the order Google requires", () => {
    expect([...ICON_NAMES]).toEqual([...ICON_NAMES].sort());
    expect(MATERIAL_SYMBOLS_SOURCE).toContain("Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200");
    const { names, url } = iconFontSource(readFileSync(join(process.cwd(), "app", "fonts.ts"), "utf8"));
    expect(names).toEqual([...ICON_NAMES]);
    expect(url).toBe(`${MATERIAL_SYMBOLS_SOURCE}&icon_names=${ICON_NAMES.join(",")}&display=block`);
    expect(listedIcons('export const ICON_NAMES = ["add", "lock"] as const;')).toEqual(new Set(["add", "lock"]));
  });

  it("serves Google's icon font from this site, saved for exactly the listed icons", () => {
    expect(MATERIAL_SYMBOLS_HREF).toBe("/fonts/material-symbols-outlined.css");
    const dir = join(process.cwd(), "public", "fonts");
    const manifest = JSON.parse(readFileSync(join(dir, "material-symbols-outlined.json"), "utf8"));
    expect(manifest.iconNames).toEqual([...ICON_NAMES]);
    expect(manifest.source).toBe(`${MATERIAL_SYMBOLS_SOURCE}&icon_names=${ICON_NAMES.join(",")}&display=block`);
    const font = readFileSync(join(dir, "material-symbols-outlined.woff2"));
    expect(font.subarray(0, 4).toString("latin1")).toBe("wOF2");
    const css = readFileSync(join(dir, "material-symbols-outlined.css"), "utf8");
    // Google's own rules, unchanged apart from where the font file lives.
    expect(css).toContain("font-display: block;");
    expect(css).toContain("font-size: 24px;");
    expect(css).not.toMatch(/googleapis|gstatic/);
  });

  it("points Google's stylesheet at the saved font file", () => {
    const google = "@font-face {\n  src: url(https://fonts.gstatic.com/l/font?kit=abc&v=1) format('woff2');\n}\n.x { font-size: 24px; }";
    expect(localStylesheet(google, "/fonts/f.woff2")).toEqual({
      fontUrl: "https://fonts.gstatic.com/l/font?kit=abc&v=1",
      css: "@font-face {\n  src: url(/fonts/f.woff2) format('woff2');\n}\n.x { font-size: 24px; }",
    });
    expect(() => localStylesheet(".x {}", "/f.woff2")).toThrow(/found 0/);
    expect(() => iconFontSource("export const X = 1;")).toThrow(/not found/);
  });

  it("finds a saved icon font that is missing, stale or changed", () => {
    const font = Buffer.from("wOF2-font");
    const sha256 = createHash("sha256").update(font).digest("hex");
    const css = "@font-face { font-family: 'Material Symbols Outlined'; font-display: block; src: url(/fonts/material-symbols-outlined.woff2) format('woff2'); }";
    const good = { manifest: JSON.stringify({ iconNames: ["add", "lock"], sha256 }), css, font };
    const icons = new Set(["add", "lock"]);
    expect(savedIconFontProblems(icons, good)).toEqual([]);
    expect(savedIconFontProblems(icons, { ...good, font: null })).toEqual([
      "public/fonts is missing the icon font material-symbols-outlined; run node scripts/fetch-icon-font.mjs",
    ]);
    expect(savedIconFontProblems(icons, { ...good, manifest: "{" })[0]).toMatch(/not valid JSON/);
    expect(savedIconFontProblems(new Set(["add", "lock", "mail"]), good)[0]).toMatch(/other icons than ICON_NAMES/);
    expect(savedIconFontProblems(icons, { ...good, manifest: JSON.stringify({ sha256 }) })[0]).toMatch(/other icons/);
    expect(savedIconFontProblems(icons, { ...good, font: Buffer.from("other") })[0]).toMatch(/not the file Google sent/);
    expect(savedIconFontProblems(icons, { ...good, css: css.replace("/fonts/", "https://fonts.gstatic.com/") })[0]).toMatch(
      /must load the font from/,
    );
    expect(savedIconFontProblems(icons, { ...good, css: css.replace("block", "swap") })[0]).toMatch(/font-display: block/);
  });

  it("finds icons the icon font would not load", () => {
    const icons = new Set(["add", "lock", "close", "grid_view", "view_list", "mail"]);
    expect(iconProblems("a.tsx", '<SMIcon name="add" />', icons)).toEqual([]);
    expect(iconProblems("a.tsx", '<SMIcon name="menu" />', icons)).toHaveLength(1);
    expect(iconProblems("a.tsx", '<SMButton icon="star">x</SMButton>', icons)).toHaveLength(1);
    expect(iconProblems("a.tsx", '<SMButton iconAfter={busy ? undefined : "lock"}>x</SMButton>', icons)).toEqual([]);
    expect(iconProblems("a.tsx", '<SMButton iconAfter={busy ? undefined : "bolt"}>x</SMButton>', icons)).toHaveLength(1);
    expect(iconProblems("a.tsx", 'const P = [{ icon: "sell" }];', icons)).toHaveLength(1);
    expect(iconProblems("a.tsx", '<span className="material-symbols-outlined">close</span>', icons)).toEqual([]);
    expect(iconProblems("a.tsx", '<span className="material-symbols-outlined">tune</span>', icons)).toHaveLength(1);
    expect(
      iconProblems("a.tsx", '<span className="material-symbols-outlined">{v === "grid" ? "grid_view" : "view_list"}</span>', icons),
    ).toEqual([]);
    expect(iconProblems("a.tsx", '<SMIcon name={open ? "remove" : "add"} />', icons)).toHaveLength(1);
  });

  it("asks for a listed file and listed icons when an icon comes from a variable", () => {
    const icons = new Set(["mail", "call"]);
    const text = 'const D = [["mail", "Email"], ["call", "Phone"]];\n<SMIcon name={ic} />';
    expect(iconProblems("app/contact/page.tsx", text, icons)).toEqual([]);
    expect(iconProblems("app/other.tsx", text, icons)).toHaveLength(1);
    expect(iconProblems("app/contact/page.tsx", text, new Set(["mail"]))).toHaveLength(1);
    expect(iconProblems("a.css", ".x { content: 'menu' }", icons)).toEqual([]);
    expect(iconProblems("app/fonts.ts", '"anything"', icons)).toEqual([]);
  });
});
