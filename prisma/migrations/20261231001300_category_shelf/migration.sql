-- Step 16: the card line and the light label on a Categories store's product
-- cards (HD-home and the other new demo stores). Both default to empty, so
-- every existing store looks as before.
ALTER TABLE "StoreProduct" ADD COLUMN "cardLine" TEXT NOT NULL DEFAULT '';
ALTER TABLE "StoreProduct" ADD COLUMN "badge" TEXT NOT NULL DEFAULT '';

-- The line under a Categories store's hero Delivery card (HD-home).
ALTER TABLE "Store" ADD COLUMN "deliveryNote" TEXT NOT NULL DEFAULT '';

-- Sets of products that go together (HD-home's "Goes together", HD-set).
CREATE TABLE "StoreSet" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "teaser" TEXT NOT NULL DEFAULT '',
    "description" TEXT NOT NULL DEFAULT '',
    "deliveryTitle" TEXT NOT NULL DEFAULT '',
    "deliveryText" TEXT NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StoreSet_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "StoreSetItem" (
    "id" TEXT NOT NULL,
    "setId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "detail" TEXT NOT NULL DEFAULT '',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "StoreSetItem_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StoreSet_storeId_slug_key" ON "StoreSet"("storeId", "slug");
CREATE INDEX "StoreSet_storeId_sortOrder_idx" ON "StoreSet"("storeId", "sortOrder");
CREATE UNIQUE INDEX "StoreSetItem_setId_productId_key" ON "StoreSetItem"("setId", "productId");
CREATE INDEX "StoreSetItem_productId_idx" ON "StoreSetItem"("productId");
ALTER TABLE "StoreSet" ADD CONSTRAINT "StoreSet_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StoreSetItem" ADD CONSTRAINT "StoreSetItem_setId_fkey" FOREIGN KEY ("setId") REFERENCES "StoreSet"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StoreSetItem" ADD CONSTRAINT "StoreSetItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "StoreProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;
