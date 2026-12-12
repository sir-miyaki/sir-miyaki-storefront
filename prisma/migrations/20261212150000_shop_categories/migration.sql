-- Shop categories: a product type for each piece and the date it was added.
-- Data changes only touch the demo catalogue (rows p1-p9 while their type is
-- still empty), and the two new demo pieces are added only where that demo
-- catalogue exists, so a store with its own products is left alone.

ALTER TABLE "Product" ADD COLUMN "type" TEXT;
ALTER TABLE "Product" ADD COLUMN "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
CREATE INDEX "Product_type_idx" ON "Product"("type");

UPDATE "Product" AS p SET "type" = v.type, "createdAt" = v.added::timestamp
FROM (VALUES
  ('p1', 'hoodies', '2026-06-02'),
  ('p2', 'pants', '2026-03-20'),
  ('p3', 'tees', '2026-03-14'),
  ('p4', 'jackets', '2026-05-30'),
  ('p5', 'hoodies', '2026-04-10'),
  ('p6', 'hats', '2026-04-02'),
  ('p7', 'jackets', '2026-04-24'),
  ('p8', 'hats', '2026-06-05'),
  ('p9', 'shorts', '2026-05-28')
) AS v(id, type, added)
WHERE p."id" = v.id AND p."type" IS NULL;

INSERT INTO "Product" ("id", "name", "collection", "cat", "price", "image", "tag", "tagTone", "soldOut", "type", "createdAt")
SELECT v.id, v.name, v.collection, v.cat::"Category", v.price, v.image, 'New', 'voltage', false, v.type, v.added::timestamp
FROM (VALUES
  ('p9a', 'Court Low Sneaker', 'Core', 'core', 1690, 'https://images.unsplash.com/photo-1780824946973-ab4e10ec90f6?w=700&q=80', 'sneakers', '2026-12-10'),
  ('p9b', 'Canvas Carry Tote', 'Accessories', 'access', 790, 'https://images.unsplash.com/photo-1572196223922-d8b7e0ab0b4d?w=700&q=80', 'bags', '2026-12-11')
) AS v(id, name, collection, cat, price, image, type, added)
WHERE EXISTS (SELECT 1 FROM "Product" WHERE "id" = 'p1')
ON CONFLICT ("id") DO NOTHING;

INSERT INTO "Variant" ("id", "size", "stock", "sku", "productId")
SELECT v.id, v.size, v.stock, v.sku, v.product
FROM (VALUES
  ('p9a-UK6', 'UK 6', 3, 'P9A-UK6', 'p9a'),
  ('p9a-UK7', 'UK 7', 5, 'P9A-UK7', 'p9a'),
  ('p9a-UK8', 'UK 8', 6, 'P9A-UK8', 'p9a'),
  ('p9a-UK9', 'UK 9', 4, 'P9A-UK9', 'p9a'),
  ('p9a-UK10', 'UK 10', 0, 'P9A-UK10', 'p9a'),
  ('p9b-Onesize', 'One size', 12, 'P9B-ONESIZE', 'p9b')
) AS v(id, size, stock, sku, product)
WHERE EXISTS (SELECT 1 FROM "Product" WHERE "id" = v.product)
ON CONFLICT ("id") DO NOTHING;
