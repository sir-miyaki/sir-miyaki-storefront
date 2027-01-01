-- Step 14 review: visit tags and product-view tags get separate daily caps,
-- so product views can never fill the cap and stop visits being counted.
ALTER TABLE "StoreVisitTag" ADD COLUMN IF NOT EXISTS "product" BOOLEAN NOT NULL DEFAULT false;
DROP INDEX IF EXISTS "StoreVisitTag_storeId_day_idx";
CREATE INDEX IF NOT EXISTS "StoreVisitTag_storeId_day_product_idx" ON "StoreVisitTag"("storeId", "day", "product");
