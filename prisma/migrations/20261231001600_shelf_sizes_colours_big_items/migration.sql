-- Step 16: HD-product's priced sizes and colour swatches, and HD-bag's big
-- items (the two-person fee and the delivery times). Every new column has a
-- default that keeps every existing store, product and order as before.
ALTER TABLE "StoreProductSize" ADD COLUMN "priceCents" INTEGER;
ALTER TABLE "StoreProductSize" ADD COLUMN "detail" TEXT NOT NULL DEFAULT '';

CREATE TABLE "StoreProductColour" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "hex" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "StoreProductColour_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StoreProductColour_productId_name_key" ON "StoreProductColour"("productId", "name");
CREATE INDEX "StoreProductColour_productId_idx" ON "StoreProductColour"("productId");
ALTER TABLE "StoreProductColour" ADD CONSTRAINT "StoreProductColour_productId_fkey" FOREIGN KEY ("productId") REFERENCES "StoreProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StoreProduct" ADD COLUMN "bigItem" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "StoreProduct" ADD COLUMN "shortName" TEXT NOT NULL DEFAULT '';
ALTER TABLE "StoreProduct" ADD COLUMN "bagLine" TEXT NOT NULL DEFAULT '';

ALTER TABLE "Store" ADD COLUMN "bigItemFeeCents" INTEGER;
ALTER TABLE "Store" ADD COLUMN "smallItemDays" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Store" ADD COLUMN "bigItemDays" TEXT NOT NULL DEFAULT '';

ALTER TABLE "StoreOrder" ADD COLUMN "bigItemCents" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "StoreOrderLine" ADD COLUMN "colour" TEXT NOT NULL DEFAULT '';

-- The Home decor demo, as HD-bag draws it: R350 for a big item, small items
-- in 2 to 4 working days, big ones in 5 to 7.
UPDATE "Store" SET "bigItemFeeCents" = 35000, "smallItemDays" = '2 to 4 working days', "bigItemDays" = '5 to 7 working days'
WHERE "slug" = 'kgosi-demo-home-decor';

-- HD-product's vase: Small · H 22 cm at R320 and Large · H 32 cm at R420,
-- in Blush clay, Sage and Bone. Its stock (12) is split across the sizes.
INSERT INTO "StoreProductSize" ("id","productId","label","stock","priceCents","detail","sortOrder")
VALUES ('demo_home_decor_vase_small','demo_home_decor_textured-stoneware-vase','Small',6,32000,'H 22 cm',0),
       ('demo_home_decor_vase_large','demo_home_decor_textured-stoneware-vase','Large',6,42000,'H 32 cm',1)
ON CONFLICT DO NOTHING;
INSERT INTO "StoreProductColour" ("id","productId","name","hex","sortOrder")
VALUES ('demo_home_decor_vase_blush','demo_home_decor_textured-stoneware-vase','Blush clay','#D9B8A6',0),
       ('demo_home_decor_vase_sage','demo_home_decor_textured-stoneware-vase','Sage','#A7B3A0',1),
       ('demo_home_decor_vase_bone','demo_home_decor_textured-stoneware-vase','Bone','#EDE6D8',2)
ON CONFLICT DO NOTHING;
UPDATE "StoreProduct" SET "stock" = 12 WHERE "id" = 'demo_home_decor_textured-stoneware-vase';

-- HD-bag's lines and the chair as a big item.
UPDATE "StoreProduct" SET "bigItem" = true, "shortName" = 'Rattan chair', "bagLine" = 'Living room · H 150 × W 95 cm · Big item'
WHERE "id" = 'demo_home_decor_rattan-peacock-chair';
UPDATE "StoreProduct" SET "bagLine" = 'Living room · H 24 cm' WHERE "id" = 'demo_home_decor_ring-vase';

-- HD-categories draws Textiles as empty and Plants & vases with 3 items. The
-- cushion covers are sold through the reading corner set and sit in no
-- category (no drawing gives them one), and Plants & vases holds three plain
-- pieces (no photos, off The collection).
UPDATE "StoreProduct" SET "categoryId" = NULL, "subCategoryId" = NULL, "category" = '', "bagLine" = 'Bone, oat and sage · 50 × 50 cm'
WHERE "id" = 'demo_home_decor_linen-cushion-covers-set-of-3';
INSERT INTO "StoreProduct" ("id","storeId","slug","name","description","category","categoryId","subCategoryId","soldBy","featured","priceCents","compareAtCents","imageUrl","tag","badge","cardLine","stock","active","sortOrder","createdAt","updatedAt")
SELECT v.id, s."id", v.slug, v.name, '', 'Plants & vases', 'demo_home_decor_plants-vases', NULL, 'each', false, v.price, NULL, NULL, '', '', v.line, 8, true, v.sort, TIMESTAMP '2026-12-30 11:00:00' - (v.sort || ' minutes')::interval, CURRENT_TIMESTAMP
FROM "Store" s, (VALUES
  ('demo_home_decor_potted-olive-tree','potted-olive-tree','Potted olive tree',45000,'Plants & vases · H 90 cm · Olive, clay pot',7),
  ('demo_home_decor_snake-plant-in-clay-pot','snake-plant-in-clay-pot','Snake plant in clay pot',38000,'Plants & vases · H 60 cm · Clay pot',8),
  ('demo_home_decor_tall-glass-vase','tall-glass-vase','Tall glass vase',26000,'Plants & vases · H 40 cm · Glass',9)
) AS v(id, slug, name, price, line, sort)
WHERE s."slug" = 'kgosi-demo-home-decor'
ON CONFLICT ("storeId","slug") DO NOTHING;
