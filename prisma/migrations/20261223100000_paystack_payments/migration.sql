-- Paystack beside PayFast: each store picks its payment company, each order
-- keeps the one it was placed with, and every trip to Paystack's checkout gets
-- its own reference (Paystack refuses a reference twice).
-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "paymentProvider" TEXT NOT NULL DEFAULT 'payfast',
ADD COLUMN     "paystackLinkedAt" TIMESTAMP(3),
ADD COLUMN     "paystackPublicKey" TEXT,
ADD COLUMN     "paystackSecretKey" TEXT,
ADD COLUMN     "paystackWebhookAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "StoreOrder" ADD COLUMN     "paymentProvider" TEXT NOT NULL DEFAULT 'payfast',
ADD COLUMN     "paystackStartUntil" TIMESTAMP(3),
ADD COLUMN     "paystackTransactionId" TEXT;

-- CreateTable
CREATE TABLE "PaystackAttempt" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "authorizationUrl" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaystackAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PaystackAttempt_reference_key" ON "PaystackAttempt"("reference");

-- CreateIndex
CREATE INDEX "PaystackAttempt_orderId_createdAt_idx" ON "PaystackAttempt"("orderId", "createdAt");

-- AddForeignKey
ALTER TABLE "PaystackAttempt" ADD CONSTRAINT "PaystackAttempt_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "StoreOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

