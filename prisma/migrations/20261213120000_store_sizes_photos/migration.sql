-- Sizes with their own stock, a hover photo, extra gallery photos and a tag on
-- store products; a hero photo on stores; the size on each order line.
ALTER TABLE "Store" ADD COLUMN "heroImageUrl" TEXT;
ALTER TABLE "StoreOrderLine" ADD COLUMN "size" TEXT NOT NULL DEFAULT '';
ALTER TABLE "StoreProduct" ADD COLUMN "galleryUrls" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN "hoverImageUrl" TEXT,
ADD COLUMN "tag" TEXT NOT NULL DEFAULT '';

CREATE TABLE "StoreProductSize" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "stock" INTEGER NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "StoreProductSize_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StoreProductSize_productId_idx" ON "StoreProductSize"("productId");
CREATE UNIQUE INDEX "StoreProductSize_productId_label_key" ON "StoreProductSize"("productId", "label");
ALTER TABLE "StoreProductSize" ADD CONSTRAINT "StoreProductSize_productId_fkey" FOREIGN KEY ("productId") REFERENCES "StoreProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Demo stores: the original shop look (classic fonts, Bone and Forest colours),
-- hero photos, and real product photos. All photos are free to use under the
-- Unsplash License. Only the three demo stores are touched.
UPDATE "Store" SET "fontPairing" = 'classic', "colorPrimary" = '#1F4D3A', "colorAccent" = '#B8954F', "colorBackground" = '#F3EEE4'
  WHERE "id" IN ('demo_streetwear','demo_bakery','demo_beauty') AND "isDemo" = true;
UPDATE "Store" SET "heroImageUrl" = 'https://images.unsplash.com/photo-1604644401890-0bd678c83788?w=1600&q=80' WHERE "id" = 'demo_streetwear' AND "isDemo" = true;
UPDATE "Store" SET "heroImageUrl" = 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=1600&q=80' WHERE "id" = 'demo_bakery' AND "isDemo" = true;
UPDATE "Store" SET "heroImageUrl" = 'https://images.unsplash.com/photo-1556228578-8c89e6adf883?w=1600&q=80' WHERE "id" = 'demo_beauty' AND "isDemo" = true;

-- Streetwear: the same hover photos the original shop used for these pieces.
UPDATE "StoreProduct" SET "hoverImageUrl" = 'https://images.unsplash.com/photo-1583743814966-8936f5b7be1a?w=700&q=80' WHERE "id" = 'demo_streetwear_meridian-tee';
UPDATE "StoreProduct" SET "hoverImageUrl" = 'https://images.unsplash.com/photo-1620799140408-edc6dcb6d633?w=700&q=80', "tag" = 'New' WHERE "id" = 'demo_streetwear_shadow-hoodie';
UPDATE "StoreProduct" SET "hoverImageUrl" = 'https://images.unsplash.com/photo-1511794322962-129ddbd0af38?w=700&q=80', "tag" = 'Sale' WHERE "id" = 'demo_streetwear_cargo-pant';
UPDATE "StoreProduct" SET "hoverImageUrl" = 'https://images.unsplash.com/photo-1544022613-e87ca75a784a?w=700&q=80' WHERE "id" = 'demo_streetwear_shell-jacket';
UPDATE "StoreProduct" SET "hoverImageUrl" = 'https://images.unsplash.com/photo-1611587475726-51e2958c96fc?w=700&q=80',
  "galleryUrls" = ARRAY['https://images.unsplash.com/photo-1775805043561-832a11d75870?w=700&q=80'] WHERE "id" = 'demo_streetwear_grid-beanie';
UPDATE "StoreProduct" SET "tag" = 'New' WHERE "id" = 'demo_streetwear_carry-tote';

-- Streetwear sizes, each with its own stock. A product's stock is the sum.
INSERT INTO "StoreProductSize" ("id","productId","label","stock","sortOrder")
SELECT v.id, v.pid, v.label, v.stock, v.ord FROM (VALUES
  ('dsz_meridian-tee_s','demo_streetwear_meridian-tee','S',5,0),
  ('dsz_meridian-tee_m','demo_streetwear_meridian-tee','M',8,1),
  ('dsz_meridian-tee_l','demo_streetwear_meridian-tee','L',8,2),
  ('dsz_meridian-tee_xl','demo_streetwear_meridian-tee','XL',4,3),
  ('dsz_shadow-hoodie_s','demo_streetwear_shadow-hoodie','S',2,0),
  ('dsz_shadow-hoodie_m','demo_streetwear_shadow-hoodie','M',4,1),
  ('dsz_shadow-hoodie_l','demo_streetwear_shadow-hoodie','L',4,2),
  ('dsz_shadow-hoodie_xl','demo_streetwear_shadow-hoodie','XL',2,3),
  ('dsz_cargo-pant_30','demo_streetwear_cargo-pant','30',2,0),
  ('dsz_cargo-pant_32','demo_streetwear_cargo-pant','32',3,1),
  ('dsz_cargo-pant_34','demo_streetwear_cargo-pant','34',3,2),
  ('dsz_cargo-pant_36','demo_streetwear_cargo-pant','36',0,3),
  ('dsz_shell-jacket_s','demo_streetwear_shell-jacket','S',1,0),
  ('dsz_shell-jacket_m','demo_streetwear_shell-jacket','M',2,1),
  ('dsz_shell-jacket_l','demo_streetwear_shell-jacket','L',2,2),
  ('dsz_shell-jacket_xl','demo_streetwear_shell-jacket','XL',0,3)
) AS v(id, pid, label, stock, ord)
WHERE EXISTS (SELECT 1 FROM "StoreProduct" p WHERE p."id" = v.pid)
ON CONFLICT ("productId","label") DO NOTHING;
UPDATE "StoreProduct" p SET "stock" = s.total
FROM (SELECT "productId", SUM("stock")::int AS total FROM "StoreProductSize" GROUP BY "productId") s
WHERE p."id" = s."productId" AND p."storeId" = 'demo_streetwear';

-- Bakery photos.
UPDATE "StoreProduct" SET "imageUrl" = 'https://images.unsplash.com/photo-1586444248902-2f64eddc13df?w=700&q=80',
  "hoverImageUrl" = 'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=700&q=80', "tag" = 'New' WHERE "id" = 'demo_bakery_sourdough-loaf';
UPDATE "StoreProduct" SET "imageUrl" = 'https://images.unsplash.com/photo-1549931319-a545dcf3bc73?w=700&q=80' WHERE "id" = 'demo_bakery_seed-rye';
UPDATE "StoreProduct" SET "imageUrl" = 'https://images.unsplash.com/photo-1621303837174-89787a7d4729?w=700&q=80', "tag" = 'Limited' WHERE "id" = 'demo_bakery_carrot-cake';
UPDATE "StoreProduct" SET "imageUrl" = 'https://images.unsplash.com/photo-1551024601-bec78aea704b?w=700&q=80', "tag" = 'Sale' WHERE "id" = 'demo_bakery_koeksisters';

-- Beauty photos.
UPDATE "StoreProduct" SET "imageUrl" = 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=700&q=80', "tag" = 'New' WHERE "id" = 'demo_beauty_marula-face-oil';
UPDATE "StoreProduct" SET "imageUrl" = 'https://images.unsplash.com/photo-1608248597279-f99d160bfcbc?w=700&q=80' WHERE "id" = 'demo_beauty_rooibos-cleanser';
UPDATE "StoreProduct" SET "imageUrl" = 'https://images.unsplash.com/photo-1571781926291-c477ebfd024b?w=700&q=80', "tag" = 'Sale' WHERE "id" = 'demo_beauty_shea-body-butter';
