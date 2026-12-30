-- Step 12, returns and refunds (OR-returns to OR-declined, GR-returns,
-- GR-return-new, GR-return-sent and their emails): a shopper's return
-- request, one per order, with the lines it asks back; and where a store's
-- returns go and its returns time (no owner screen sets them yet).
-- No money moves through Kgosi: refunds stay shut (lib/shop/refund.ts).
-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "returnsAddress" TEXT NOT NULL DEFAULT '',
ADD COLUMN     "returnsDays" INTEGER NOT NULL DEFAULT 14;

-- CreateTable
CREATE TABLE "StoreReturn" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "shopperId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "reason" TEXT NOT NULL,
    "message" TEXT NOT NULL DEFAULT '',
    "askedCents" INTEGER NOT NULL,
    "refundWhen" TEXT,
    "approvedAt" TIMESTAMP(3),
    "declineReason" TEXT,
    "declineMessage" TEXT,
    "declinedAt" TIMESTAMP(3),
    "refundCents" INTEGER,
    "refundDelivery" BOOLEAN NOT NULL DEFAULT false,
    "restock" BOOLEAN NOT NULL DEFAULT false,
    "refundNote" TEXT,
    "refundFailedAt" TIMESTAMP(3),
    "refundError" TEXT,
    "refundedAt" TIMESTAMP(3),
    "refundedByOwner" BOOLEAN NOT NULL DEFAULT false,
    "restockedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreReturn_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreReturnLine" (
    "id" TEXT NOT NULL,
    "returnId" TEXT NOT NULL,
    "orderLineId" TEXT NOT NULL,
    "productId" TEXT,
    "name" TEXT NOT NULL,
    "size" TEXT NOT NULL DEFAULT '',
    "unitCents" INTEGER NOT NULL,
    "qty" INTEGER NOT NULL,

    CONSTRAINT "StoreReturnLine_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StoreReturn_orderId_key" ON "StoreReturn"("orderId");

-- CreateIndex
CREATE INDEX "StoreReturn_storeId_status_createdAt_idx" ON "StoreReturn"("storeId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "StoreReturn_shopperId_createdAt_idx" ON "StoreReturn"("shopperId", "createdAt");

-- CreateIndex
CREATE INDEX "StoreReturnLine_returnId_idx" ON "StoreReturnLine"("returnId");

-- AddForeignKey
ALTER TABLE "StoreReturn" ADD CONSTRAINT "StoreReturn_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreReturn" ADD CONSTRAINT "StoreReturn_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "StoreOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreReturn" ADD CONSTRAINT "StoreReturn_shopperId_fkey" FOREIGN KEY ("shopperId") REFERENCES "shopper"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreReturnLine" ADD CONSTRAINT "StoreReturnLine_returnId_fkey" FOREIGN KEY ("returnId") REFERENCES "StoreReturn"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- The demos' returns address, as EM-return-approved draws it.
UPDATE "Store" SET "returnsAddress" = "name" || ', Returns, 8 Example Road, Johannesburg, 2001'
WHERE "isDemo" = true AND "returnsAddress" = '';
