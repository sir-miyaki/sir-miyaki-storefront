// The five new demo stores' photos, taken from the approved HD, GF, PH, PT and TY
// drawings and served from public/demo/<store>/ (migration 20270101000100_demo_store_photos).
import { describe, expect, it } from "vitest";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/db";
import { safeImageSrc } from "@/lib/shop/theme";
import { shelfLook } from "@/lib/shop/shelf-looks";

const STORES: Record<string, { hero: string; products: Record<string, string> }> = {
  "home-decor": {
    "hero": "hero",
    "products": {
      "textured-stoneware-vase": "textured-stoneware-vase",
      "ring-vase": "ring-vase",
      "rattan-peacock-chair": "rattan-peacock-chair",
      "dried-palm-leaves-in-vase": "dried-palm-leaves-in-vase",
      "ceramic-shapes-set-of-5": "ceramic-shapes-set-of-5",
      "carved-wooden-elephant": "carved-wooden-elephant",
      "linen-cushion-covers-set-of-3": "linen-cushion-covers-set-of-3"
    }
  },
  "handmade-gifts": {
    "hero": "hero",
    "products": {
      "hand-built-animal-mug": "hand-built-animal-mug",
      "hand-poured-soy-candle": "hand-poured-soy-candle",
      "embroidered-hoop-with-a-name": "embroidered-hoop-with-a-name",
      "lavender-sachets-set-of-3": "lavender-sachets",
      "lavender-sachets-set-of-6": "lavender-sachets",
      "gift-box-candle-salts-straw-stars": "gift-box-candle-salts-straw-stars",
      "carved-wooden-elephant": "carved-wooden-elephant"
    }
  },
  "phone-accessories": {
    "hero": "hero",
    "products": {
      "soft-silicone-case": "soft-silicone-case",
      "slim-matte-case": "slim-matte-case",
      "braided-usb-c-cable-1-m": "braided-usb-c-cable-1-m",
      "20-w-usb-c-wall-charger": "20-w-usb-c-wall-charger",
      "wireless-earbuds-with-case": "wireless-earbuds-with-case",
      "charger-and-two-cables-set": "hero"
    }
  },
  "pet-supplies": {
    "hero": "small-breed-dog-food-lamb-3-kg",
    "products": {
      "adult-dog-food-chicken-and-rice": "adult-dog-food-chicken-and-rice",
      "small-breed-dog-food-lamb-3-kg": "small-breed-dog-food-lamb-3-kg",
      "training-treats-beef-500-g": "training-treats-beef-500-g",
      "padded-dog-bed-medium": "padded-dog-bed-medium",
      "soft-walking-harness-medium": "soft-walking-harness-medium",
      "feather-wand-cat-toy": "feather-wand-cat-toy"
    }
  },
  "kids-toys": {
    "hero": "wooden-forest-and-animals",
    "products": {
      "wooden-number-train": "wooden-number-train",
      "wooden-dinosaurs-set-of-3": "wooden-dinosaurs-set-of-3",
      "soft-colour-blocks-24-pieces": "soft-colour-blocks-24-pieces",
      "wooden-forest-and-animals": "wooden-forest-and-animals",
      "safari-animals-and-blocks": "safari-animals-and-blocks"
    }
  }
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

describe.each(Object.entries(STORES))("Kgosi demo %s photo files", (store, { hero, products }) => {
  const dir = path.join(process.cwd(), "public/demo", store);
  const files = [...new Set([hero, ...Object.values(products)])];

  it.each(files)("%s.webp exists, is WebP and is under its size cap", (name) => {
    const file = path.join(dir, `${name}.webp`);
    expect(existsSync(file)).toBe(true);
    const { w, h } = webpSize(readFileSync(file));
    expect(Math.max(w, h)).toBeLessThanOrEqual(800);
    expect(Math.min(w, h)).toBeGreaterThan(100);
    expect(statSync(file).size).toBeLessThan(100_000);
  });

  it("holds only WebP photos the migration uses (no drawing files)", () => {
    const used = new Set(files.map((f) => `${f}.webp`));
    for (const f of readdirSync(dir)) expect(used.has(f), f).toBe(true);
  });
});

describe("migration 20270101000100_demo_store_photos", () => {
  const sql = readFileSync("prisma/migrations/20270101000100_demo_store_photos/migration.sql", "utf8");
  const stmts = sql.split(";").map((s) => s.replace(/--.*$/gm, "").trim()).filter(Boolean);

  it("adds the set photo column and otherwise only updates rows of the five demo stores", () => {
    expect(stmts[0]).toBe('ALTER TABLE "StoreSet" ADD COLUMN "imageUrl" TEXT');
    const count = Object.values(STORES).reduce((n, s) => n + 1 + Object.keys(s.products).length, 0) + 1;
    expect(stmts.length - 1).toBe(count);
    for (const s of stmts.slice(1)) {
      expect(s).toMatch(/^UPDATE "/);
      expect(Object.keys(STORES).some((k) => s.includes(`'kgosi-demo-${k}'`))).toBe(true);
    }
  });

  it.each(Object.entries(STORES))("points %s's hero and every drawn product at the site's files", async (key, { hero, products }) => {
    const store = await prisma.store.findUnique({ where: { slug: `kgosi-demo-${key}` } });
    expect(store?.heroImageUrl).toBe(`/demo/${key}/${hero}.webp`);
    expect(safeImageSrc(store?.heroImageUrl)).toBe(store?.heroImageUrl);
    const rows = await prisma.storeProduct.findMany({ where: { storeId: store!.id } });
    for (const [slug, file] of Object.entries(products)) {
      const p = rows.find((x) => x.slug === slug);
      expect(p?.imageUrl, slug).toBe(`/demo/${key}/${file}.webp`);
      expect(safeImageSrc(p?.imageUrl)).toBe(p?.imageUrl);
    }
    // A product the drawings don't show keeps the plain no-photo card.
    for (const p of rows) if (!(p.slug in products)) expect(p.imageUrl, p.slug).toBeNull();
  });

  it("gives the reading corner set its drawn cover", async () => {
    const set = await prisma.storeSet.findFirst({ where: { slug: "reading-corner", store: { slug: "kgosi-demo-home-decor" } } });
    expect(set?.imageUrl).toBe("/demo/home-decor/rattan-peacock-chair.webp");
  });

  it("leaves every other store's photos alone", async () => {
    const slugs = Object.keys(STORES).map((k) => `kgosi-demo-${k}`);
    const others = await prisma.storeProduct.findMany({ where: { store: { slug: { notIn: slugs } } }, select: { imageUrl: true, store: { select: { slug: true } } } });
    for (const p of others) for (const k of Object.keys(STORES)) expect(p.imageUrl ?? "").not.toContain(`/demo/${k}/`);
  });
});

describe("band tiles name a drawn product", () => {
  it.each([
    ["Handmade gifts", "handmade-gifts"],
    ["Kids' toys", "kids-toys"],
  ])("each %s tile's photo is one of the store's drawn products", (kind, key) => {
    const tiles = shelfLook(kind)?.gift?.band.tiles ?? [];
    expect(tiles.length).toBe(3);
    for (const t of tiles) expect(Object.keys(STORES[key].products)).toContain(t.photo);
  });
});
