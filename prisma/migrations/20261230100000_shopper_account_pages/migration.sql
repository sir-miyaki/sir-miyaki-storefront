-- Step 7: shopper account pages (GR-details, GR-emails, GR-addresses) and EM-welcome's reply-to.
-- AlterTable
ALTER TABLE "shopper" ADD COLUMN "phone" TEXT,
ADD COLUMN "backInStockOptIn" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "EmailOutbox" ADD COLUMN "replyTo" TEXT;

-- CreateTable
CREATE TABLE "shopper_address" (
    "id" TEXT NOT NULL,
    "shopperId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "street" TEXT NOT NULL,
    "complex" TEXT,
    "suburb" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "province" TEXT NOT NULL,
    "postalCode" TEXT NOT NULL,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shopper_address_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "shopper_address_shopperId_idx" ON "shopper_address"("shopperId");

-- AddForeignKey
ALTER TABLE "shopper_address" ADD CONSTRAINT "shopper_address_shopperId_fkey" FOREIGN KEY ("shopperId") REFERENCES "shopper"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "shopper_address_shopperId_storeId_idx" ON "shopper_address"("shopperId", "storeId");

-- One default address per shopper (not expressible in schema.prisma).
CREATE UNIQUE INDEX "shopper_address_one_default" ON "shopper_address"("shopperId") WHERE "isDefault";

-- AddForeignKey
ALTER TABLE "shopper_address" ADD CONSTRAINT "shopper_address_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
