-- Step 16, the gift stores (GF-*, TY-*): gift wraps, the gift message and its cap, the send-ahead fee, made-to-order days, a name on a product, age and small parts, product page sections; and the order's gift choices and fees. No data here: the demos come in their own migrations.
-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "deliveryMaxDays" INTEGER,
ADD COLUMN     "giftLine" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "giftMessageMax" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "giftNote" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "splitShipCents" INTEGER,
ADD COLUMN     "town" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "StoreOrder" ADD COLUMN     "giftFor" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "giftHidePrices" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "giftMessage" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "giftOtherAddress" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "giftWrapCents" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "giftWrapName" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "splitShipCents" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "StoreOrderLine" ADD COLUMN     "personal" TEXT NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE "StoreProduct" ADD COLUMN     "ageMin" INTEGER,
ADD COLUMN     "bagNote" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "likes" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "makeDays" INTEGER,
ADD COLUMN     "optionLabel" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "pdpKicker" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "pdpTags" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "personaliseDrawing" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "personaliseLabel" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "personaliseMax" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "personaliseNote" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "similarSlug" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "smallParts" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "warningText" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "warningTitle" TEXT NOT NULL DEFAULT '';

-- CreateTable
CREATE TABLE "StoreGiftWrap" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "line" TEXT NOT NULL DEFAULT '',
    "priceCents" INTEGER NOT NULL DEFAULT 0,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "StoreGiftWrap_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreProductSection" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "rows" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "open" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "StoreProductSection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StoreGiftWrap_storeId_sortOrder_idx" ON "StoreGiftWrap"("storeId", "sortOrder");

-- CreateIndex
CREATE INDEX "StoreProductSection_productId_sortOrder_idx" ON "StoreProductSection"("productId", "sortOrder");

-- AddForeignKey
ALTER TABLE "StoreGiftWrap" ADD CONSTRAINT "StoreGiftWrap_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreProductSection" ADD CONSTRAINT "StoreProductSection_productId_fkey" FOREIGN KEY ("productId") REFERENCES "StoreProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;

