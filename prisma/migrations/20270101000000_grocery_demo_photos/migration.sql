-- Grocery demo photos, taken from the approved GA and GN drawings and served from /demo/grocery/.
-- Only rows of the store with slug kgosi-demo-grocery change.
UPDATE "Store" SET "heroImageUrl" = '/demo/grocery/hero.webp' WHERE "slug" = 'kgosi-demo-grocery';
UPDATE "StoreProduct" SET "imageUrl" = '/demo/grocery/seasonal-fruit-box.webp' WHERE "slug" = 'seasonal-fruit-box' AND "storeId" = (SELECT "id" FROM "Store" WHERE "slug" = 'kgosi-demo-grocery');
UPDATE "StoreProduct" SET "imageUrl" = '/demo/grocery/strawberries.webp' WHERE "slug" = 'strawberries' AND "storeId" = (SELECT "id" FROM "Store" WHERE "slug" = 'kgosi-demo-grocery');
UPDATE "StoreProduct" SET "imageUrl" = '/demo/grocery/potatoes.webp' WHERE "slug" = 'potatoes-7kg' AND "storeId" = (SELECT "id" FROM "Store" WHERE "slug" = 'kgosi-demo-grocery');
UPDATE "StoreProduct" SET "imageUrl" = '/demo/grocery/red-onions.webp' WHERE "slug" = 'red-onions-2kg' AND "storeId" = (SELECT "id" FROM "Store" WHERE "slug" = 'kgosi-demo-grocery');
UPDATE "StoreProduct" SET "imageUrl" = '/demo/grocery/long-grain-rice.webp' WHERE "slug" = 'long-grain-rice-2kg' AND "storeId" = (SELECT "id" FROM "Store" WHERE "slug" = 'kgosi-demo-grocery');
UPDATE "StoreProduct" SET "imageUrl" = '/demo/grocery/olive-oil.webp' WHERE "slug" = 'olive-oil-500ml' AND "storeId" = (SELECT "id" FROM "Store" WHERE "slug" = 'kgosi-demo-grocery');
UPDATE "StoreProduct" SET "imageUrl" = '/demo/grocery/spanspek-melon.webp' WHERE "slug" = 'spanspek-melon' AND "storeId" = (SELECT "id" FROM "Store" WHERE "slug" = 'kgosi-demo-grocery');
UPDATE "StoreRecipe" SET "imageUrl" = '/demo/grocery/seasonal-fruit-box.webp' WHERE "slug" = 'strawberry-and-mint-salad' AND "storeId" = (SELECT "id" FROM "Store" WHERE "slug" = 'kgosi-demo-grocery');
UPDATE "StoreRecipe" SET "imageUrl" = '/demo/grocery/potatoes.webp' WHERE "slug" = 'crispy-roast-potatoes' AND "storeId" = (SELECT "id" FROM "Store" WHERE "slug" = 'kgosi-demo-grocery');
UPDATE "StoreRecipe" SET "imageUrl" = '/demo/grocery/hero.webp' WHERE "slug" = 'onion-and-rice-pilaf' AND "storeId" = (SELECT "id" FROM "Store" WHERE "slug" = 'kgosi-demo-grocery');
