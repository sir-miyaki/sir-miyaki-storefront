-- Step 14, store visits (FO-visits): where each day's visits came from, as a
-- coarse source only, and each product page's views per day. No address, IP
-- or browser is kept.
CREATE TABLE IF NOT EXISTS "StoreVisitSource" (
    "storeId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "source" TEXT NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "StoreVisitSource_pkey" PRIMARY KEY ("storeId","day","source"),
    CONSTRAINT "StoreVisitSource_source_check" CHECK ("source" IN ('whatsapp', 'instagram', 'facebook', 'google', 'direct', 'other'))
);

CREATE TABLE IF NOT EXISTS "StoreProductViewDay" (
    "storeId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "StoreProductViewDay_pkey" PRIMARY KEY ("storeId","productId","day")
);

CREATE INDEX IF NOT EXISTS "StoreProductViewDay_storeId_day_idx" ON "StoreProductViewDay"("storeId", "day");

ALTER TABLE "StoreVisitSource" ADD CONSTRAINT "StoreVisitSource_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StoreProductViewDay" ADD CONSTRAINT "StoreProductViewDay_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StoreProductViewDay" ADD CONSTRAINT "StoreProductViewDay_productId_fkey" FOREIGN KEY ("productId") REFERENCES "StoreProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;
