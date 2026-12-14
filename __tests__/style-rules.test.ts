// The build check behind STYLE_RULES.md: only the original fonts, seal only.
import { describe, expect, it } from "vitest";
// @ts-expect-error plain .mjs script, no types
import {
  checkRepo,
  fileProblems,
  fontValueProblems,
  fontExpressionLiterals,
  iconProblems,
  listedIcons,
} from "../scripts/style-check.mjs";
import { ICON_NAMES, MATERIAL_SYMBOLS_HREF } from "../app/fonts";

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
    expect(MATERIAL_SYMBOLS_HREF).toContain(`&icon_names=${ICON_NAMES.join(",")}&`);
    expect(MATERIAL_SYMBOLS_HREF).toContain("opsz,wght,FILL,GRAD@20..48,100..700,0..1,-50..200");
    expect(MATERIAL_SYMBOLS_HREF.endsWith("&display=block")).toBe(true);
    expect(listedIcons('export const ICON_NAMES = ["add", "lock"] as const;')).toEqual(new Set(["add", "lock"]));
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
