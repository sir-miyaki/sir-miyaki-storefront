/**
 * Store pages load a smaller copy of the icon font (fix/store-icon-font).
 * The phone speed check measures a store home, and the full 120 KB icon font
 * competed with the hero photo. A store page now loads only STORE_ICON_NAMES,
 * the same Google font for fewer icons, so every icon draws exactly as before.
 */
import { describe, expect, it, vi, beforeEach } from "vitest";
import { render } from "@testing-library/react";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { ReactElement, ReactNode } from "react";
import {
  ICON_NAMES,
  MATERIAL_SYMBOLS_HREF,
  MATERIAL_SYMBOLS_SOURCE,
  STORE_ICON_NAMES,
  STORE_SYMBOLS_HREF,
} from "@/app/fonts";
import { ICON_FONTS, iconFontSource } from "../scripts/fetch-icon-font.mjs";
import {
  checkRepo,
  listedIcons,
  savedIconFontProblems,
  storeIconProblems,
  storeListProblems,
  storePageFiles,
} from "../scripts/style-check.mjs";
import { RESERVED_SLUGS, isStorePath } from "@/lib/routes";

const nav = vi.hoisted(() => ({ path: "/kgosi-demo-streetwear" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));
const h = vi.hoisted(() => ({ path: null as string | null }));
vi.mock("next/headers", () => ({
  headers: async () => new Headers(h.path ? { "x-kgosi-path": h.path } : {}),
}));

import { IconFontUpgrade } from "@/components/shell/IconFont";
import RootLayout from "@/app/layout";

const ROOT = process.cwd();
const FONTS_DIR = join(ROOT, "public", "fonts");

describe("the store pages' icon list", () => {
  it("is sorted, holds only icons the full font has, and is what the fetch script asks Google for", () => {
    expect([...STORE_ICON_NAMES]).toEqual([...STORE_ICON_NAMES].sort());
    for (const n of STORE_ICON_NAMES) expect(ICON_NAMES as readonly string[]).toContain(n);
    const { names, url } = iconFontSource(readFileSync(join(ROOT, "app", "fonts.ts"), "utf8"), "STORE_ICON_NAMES");
    expect(names).toEqual([...STORE_ICON_NAMES]);
    expect(url).toBe(`${MATERIAL_SYMBOLS_SOURCE}&icon_names=${STORE_ICON_NAMES.join(",")}&display=block`);
    expect(ICON_FONTS).toEqual([
      { list: "ICON_NAMES", base: "material-symbols-outlined" },
      { list: "STORE_ICON_NAMES", base: "material-symbols-outlined-store" },
    ]);
    expect(() => iconFontSource("export const MATERIAL_SYMBOLS_SOURCE = \"x\";", "STORE_ICON_NAMES")).toThrow(/STORE_ICON_NAMES/);
  });

  it("is read on its own, not mixed up with ICON_NAMES", () => {
    const text = 'export const ICON_NAMES = ["add", "lock", "mail"] as const;\nexport const STORE_ICON_NAMES = ["lock"] as const;';
    expect(listedIcons(text)).toEqual(new Set(["add", "lock", "mail"]));
    expect(listedIcons(text, "STORE_ICON_NAMES")).toEqual(new Set(["lock"]));
  });

  it("finds a list out of order or with an icon the full font lacks", () => {
    const icons = new Set(["add", "lock"]);
    expect(storeListProblems(icons, new Set(["add", "lock"]))).toEqual([]);
    expect(storeListProblems(icons, new Set(["lock", "add"]))[0]).toMatch(/alphabetical/);
    expect(storeListProblems(icons, new Set(["add", "tune"]))).toEqual([
      'STORE_ICON_NAMES has "tune", which is not in ICON_NAMES (app/fonts.ts)',
    ]);
  });
});

describe("the saved store font", () => {
  it("is Google's file for exactly STORE_ICON_NAMES, with the full font's rules", () => {
    const manifest = JSON.parse(readFileSync(join(FONTS_DIR, "material-symbols-outlined-store.json"), "utf8"));
    expect(manifest.iconNames).toEqual([...STORE_ICON_NAMES]);
    const font = readFileSync(join(FONTS_DIR, "material-symbols-outlined-store.woff2"));
    const full = readFileSync(join(FONTS_DIR, "material-symbols-outlined.woff2"));
    expect(font.subarray(0, 4).toString("latin1")).toBe("wOF2");
    expect(font.length).toBeLessThan(full.length / 4);
    const css = readFileSync(join(FONTS_DIR, "material-symbols-outlined-store.css"), "utf8");
    const fullCss = readFileSync(join(FONTS_DIR, "material-symbols-outlined.css"), "utf8");
    // Same family, weights, display and class rules; only the file differs.
    expect(css.replace("material-symbols-outlined-store.woff2", "material-symbols-outlined.woff2")).toBe(fullCss);
    expect(STORE_SYMBOLS_HREF).toBe("/fonts/material-symbols-outlined-store.css");
  });

  it("draws every store icon exactly as the full font does, at every weight and fill", async () => {
    const fontkit = await import("fontkit");
    const open = (f: string) => fontkit.create(readFileSync(join(FONTS_DIR, f))) as import("fontkit").Font;
    const small = open("material-symbols-outlined-store.woff2");
    const full = open("material-symbols-outlined.woff2");
    expect(small.unitsPerEm).toBe(full.unitsPerEm);
    expect([small.ascent, small.descent]).toEqual([full.ascent, full.descent]);
    const settings = [{}, { wght: 400, FILL: 0, GRAD: 0, opsz: 24 }, { wght: 700, FILL: 1, GRAD: 200, opsz: 48 }, { wght: 100, FILL: 0, GRAD: -50, opsz: 20 }];
    for (const name of STORE_ICON_NAMES) {
      for (const v of settings) {
        const a = (Object.keys(v).length ? small.getVariation(v) : small).layout(name);
        const b = (Object.keys(v).length ? full.getVariation(v) : full).layout(name);
        expect(a.glyphs, name).toHaveLength(1);
        expect(a.glyphs[0].path.toSVG(), `${name} ${JSON.stringify(v)}`).toBe(b.glyphs[0].path.toSVG());
        expect(a.glyphs[0].advanceWidth).toBe(b.glyphs[0].advanceWidth);
      }
    }
  });

  it("is checked like the full font, under its own name", () => {
    const { createHash } = require("node:crypto") as typeof import("node:crypto");
    const font = Buffer.from("wOF2-font");
    const sha256 = createHash("sha256").update(font).digest("hex");
    const css = "@font-face { font-family: 'Material Symbols Outlined'; font-display: block; src: url(/fonts/x-store.woff2) format('woff2'); }";
    const good = { manifest: JSON.stringify({ iconNames: ["lock"], sha256 }), css, font };
    const icons = new Set(["lock"]);
    expect(savedIconFontProblems(icons, good, "x-store", "STORE_ICON_NAMES")).toEqual([]);
    expect(savedIconFontProblems(new Set(["add"]), good, "x-store", "STORE_ICON_NAMES")[0]).toBe(
      "the saved icon font x-store has other icons than STORE_ICON_NAMES (app/fonts.ts); run node scripts/fetch-icon-font.mjs",
    );
    expect(savedIconFontProblems(icons, { ...good, css: css.replace("Material Symbols Outlined", "Other") }, "x-store")[0]).toMatch(
      /must keep the family/,
    );
    expect(savedIconFontProblems(icons, good)[0]).toMatch(/must load the font from \/fonts\/material-symbols-outlined\.woff2/);
  });
});

describe("which files a store page can render", () => {
  it("covers app/[store], the root pages and the shared shopper parts they import, not the dashboard", () => {
    const files = storePageFiles(ROOT);
    for (const f of [
      "app/[store]/layout.tsx",
      "app/layout.tsx",
      "app/not-found.tsx",
      "app/error.tsx",
      "components/shell/Header.tsx",
      "components/shell/IconFont.tsx",
      "components/storefront/StoreCollection.tsx",
      "components/ui/SMButton.tsx",
      "app/cart/CartDrawer.tsx",
      "lib/routes.ts",
    ])
      expect(files).toContain(f);
    expect(files.some((f) => f.startsWith("app/dashboard/") || f.startsWith("app/crm/"))).toBe(false);
  });

  it("fails a store-page icon missing from STORE_ICON_NAMES, a variable's icons too, and leaves other pages alone", () => {
    const root = mkdtempSync(join(tmpdir(), "store-icons-"));
    const put = (file: string, text: string) => {
      mkdirSync(dirname(join(root, file)), { recursive: true });
      writeFileSync(join(root, file), text);
    };
    put("app/[store]/page.tsx", 'import { P } from "../../components/marketing/Sections";\nimport X from "@/components/storefront/X";\n<SMIcon name="lock" />');
    put("components/storefront/X.tsx", '<span className="material-symbols-outlined">menu</span>');
    put("components/storefront/X.test.tsx", '<SMIcon name="tune" />');
    put("components/marketing/Sections.tsx", 'const D = [["mail", "Email"]];\n<SMIcon name={ic} />');
    put("app/dashboard/page.tsx", '<SMIcon name="settings" />');
    expect(storeIconProblems(root, new Set(["lock"]))).toEqual([
      'components/marketing/Sections.tsx:1 uses icon "mail", which is not in STORE_ICON_NAMES (app/fonts.ts), which store pages load',
      'components/storefront/X.tsx:1 uses icon "menu", which is not in STORE_ICON_NAMES (app/fonts.ts), which store pages load',
    ]);
    expect(storeIconProblems(root, new Set(["lock", "mail", "menu"]))).toEqual([]);
  });

  it("passes on the repo", () => {
    expect(checkRepo(ROOT)).toEqual([]);
  });
});

describe("store paths", () => {
  it("are a store-shaped first part that is no Kgosi page", () => {
    expect(isStorePath("/kgosi-demo-streetwear")).toBe(true);
    expect(isStorePath("/kgosi-demo-streetwear/p/meridian-tee")).toBe(true);
    expect(isStorePath("/kgosi-demo-grocery/cart")).toBe(true);
    for (const p of ["/", "", null, undefined, "/pricing", "/signup", "/dashboard/x", "/crm", "/privacy", "/a", "/Upper"]) expect(isStorePath(p)).toBe(false);
  });

  it("never take a top-level Kgosi page for a store", () => {
    const tops = readdirSync(join(ROOT, "app")).filter(
      (n) => statSync(join(ROOT, "app", n)).isDirectory() && !/^[([_]/.test(n),
    );
    expect(tops.length).toBeGreaterThan(10);
    for (const t of tops) expect(RESERVED_SLUGS.has(t), t).toBe(true);
  });
});

describe("the root layout's icon font", () => {
  type El = ReactElement<{ children?: ReactNode; href?: string; rel?: string }>;
  const links = (node: unknown, out: string[] = []): string[] => {
    if (Array.isArray(node)) node.forEach((n) => links(n, out));
    else if (node && typeof node === "object" && "props" in node) {
      const el = node as El;
      if (el.type === "link" && el.props.rel === "stylesheet" && el.props.href) out.push(el.props.href);
      links(el.props.children, out);
    }
    return out;
  };
  const upgrade = (node: unknown): { startedOnStore: boolean } | null => {
    if (Array.isArray(node)) return node.map(upgrade).find(Boolean) ?? null;
    if (node && typeof node === "object" && "props" in node) {
      const el = node as ReactElement<{ startedOnStore: boolean; children?: ReactNode }>;
      if (el.type === IconFontUpgrade) return el.props;
      return upgrade(el.props.children);
    }
    return null;
  };
  beforeEach(() => { h.path = null; });

  it("gives a store page only the store copy", async () => {
    h.path = "/kgosi-demo-streetwear";
    const el = await RootLayout({ children: null });
    expect(links(el)).toEqual([STORE_SYMBOLS_HREF]);
    expect(upgrade(el)).toMatchObject({ startedOnStore: true });
  });

  it("gives every other page the full set, as before", async () => {
    for (const p of ["/", "/pricing", "/signup", "/dashboard/kgosi-demo-streetwear", "/crm", null]) {
      h.path = p;
      const el = await RootLayout({ children: null });
      expect(links(el), String(p)).toEqual([MATERIAL_SYMBOLS_HREF]);
      expect(upgrade(el)).toMatchObject({ startedOnStore: false });
    }
  });
});

describe("IconFontUpgrade", () => {
  it("adds nothing while a visit stays on store pages, or began on the full set", () => {
    nav.path = "/kgosi-demo-streetwear/p/meridian-tee";
    expect(render(<IconFontUpgrade startedOnStore fullHref="/full.css" />).container.innerHTML).toBe("");
    nav.path = "/pricing";
    expect(render(<IconFontUpgrade startedOnStore={false} fullHref="/full.css" />).container.innerHTML).toBe("");
  });

  it("adds the full set once a store visit reaches a Kgosi page, and keeps it", () => {
    nav.path = "/kgosi-demo-streetwear";
    const { container, rerender } = render(<IconFontUpgrade startedOnStore fullHref="/full.css" />);
    expect(container.querySelector("link")).toBeNull();
    nav.path = "/privacy";
    rerender(<IconFontUpgrade startedOnStore fullHref="/full.css" />);
    expect(container.querySelector('link[rel="stylesheet"]')?.getAttribute("href")).toBe("/full.css");
    nav.path = "/kgosi-demo-streetwear";
    rerender(<IconFontUpgrade startedOnStore fullHref="/full.css" />);
    expect(container.querySelector('link[rel="stylesheet"]')?.getAttribute("href")).toBe("/full.css");
  });
});
