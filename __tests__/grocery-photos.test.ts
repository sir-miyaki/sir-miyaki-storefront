// The Grocery demo store's photos, taken from the approved GA and GN drawings
// and served from public/demo/grocery/ (migration 20270101000000_grocery_demo_photos).
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/db";
import { safeImageSrc } from "@/lib/shop/theme";

const DIR = path.join(process.cwd(), "public/demo/grocery");
const PRODUCTS: Record<string, string> = {
  "seasonal-fruit-box": "seasonal-fruit-box",
  strawberries: "strawberries",
  "potatoes-7kg": "potatoes",
  "red-onions-2kg": "red-onions",
  "long-grain-rice-2kg": "long-grain-rice",
  "olive-oil-500ml": "olive-oil",
  "spanspek-melon": "spanspek-melon",
};
const RECIPES: Record<string, string> = {
  "strawberry-and-mint-salad": "seasonal-fruit-box",
  "crispy-roast-potatoes": "potatoes",
  "onion-and-rice-pilaf": "hero",
};

/** Width and height from a WebP's VP8, VP8L or VP8X header. */
function webpSize(buf: Buffer): { w: number; h: number } {
  expect(buf.toString("ascii", 0, 4)).toBe("RIFF");
  expect(buf.toString("ascii", 8, 12)).toBe("WEBP");
  const kind = buf.toString("ascii", 12, 16);
  if (kind === "VP8 ") return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  if (kind === "VP8L") {
    const b = buf.readUInt32LE(21);
    return { w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 };
  }
  return { w: buf.readUIntLE(24, 3) + 1, h: buf.readUIntLE(27, 3) + 1 };
}

describe("Grocery demo photo files", () => {
  const files = [...new Set([...Object.values(PRODUCTS), ...Object.values(RECIPES), "hero"])];
  it.each(files)("%s.webp exists, is WebP and is under its size cap", (name) => {
    const file = path.join(DIR, `${name}.webp`);
    expect(existsSync(file)).toBe(true);
    const { w, h } = webpSize(readFileSync(file));
    expect(Math.max(w, h)).toBeLessThanOrEqual(name === "hero" ? 1400 : 800);
    expect(Math.min(w, h)).toBeGreaterThan(100);
    expect(statSync(file).size).toBeLessThan(300_000);
  });
});

describe("migration 20270101000000_grocery_demo_photos", () => {
  const sql = readFileSync("prisma/migrations/20270101000000_grocery_demo_photos/migration.sql", "utf8");

  it("only updates rows of the Grocery demo store", () => {
    const stmts = sql.split(";").map((s) => s.replace(/--.*$/gm, "").trim()).filter(Boolean);
    expect(stmts.length).toBe(11);
    for (const s of stmts) {
      expect(s).toMatch(/^UPDATE "/);
      expect(s).toContain("'kgosi-demo-grocery'");
    }
  });

  it("points the store's hero, every drawn product and every recipe at the site's files", async () => {
    const store = await prisma.store.findUnique({ where: { slug: "kgosi-demo-grocery" } });
    expect(store?.heroImageUrl).toBe("/demo/grocery/hero.webp");
    const products = await prisma.storeProduct.findMany({ where: { storeId: store!.id } });
    for (const [slug, file] of Object.entries(PRODUCTS)) {
      const p = products.find((x) => x.slug === slug);
      expect(p?.imageUrl, slug).toBe(`/demo/grocery/${file}.webp`);
      expect(safeImageSrc(p?.imageUrl)).toBe(p?.imageUrl);
    }
    const recipes = await prisma.storeRecipe.findMany({ where: { storeId: store!.id } });
    for (const [slug, file] of Object.entries(RECIPES)) {
      expect(recipes.find((x) => x.slug === slug)?.imageUrl, slug).toBe(`/demo/grocery/${file}.webp`);
    }
  });

  it("leaves the other demo stores' photos on their own hosts", async () => {
    const others = await prisma.storeProduct.findMany({
      where: { store: { isDemo: true, slug: { not: "kgosi-demo-grocery" } } },
      select: { imageUrl: true },
    });
    for (const p of others) expect(p.imageUrl ?? "").not.toContain("/demo/grocery/");
  });
});
