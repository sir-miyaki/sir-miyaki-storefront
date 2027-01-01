-- Refunds go back through the store's own PayFast or Paystack (1 Jan 2027):
-- one row per try, the refund's history and its double-send guard.
CREATE TABLE "RefundAttempt" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "returnId" TEXT,
    "cents" INTEGER NOT NULL,
    "provider" TEXT NOT NULL,
    "byUserId" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'sending',
    "code" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "doneAt" TIMESTAMP(3),
    CONSTRAINT "RefundAttempt_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RefundAttempt_orderId_state_idx" ON "RefundAttempt"("orderId", "state");
CREATE INDEX "RefundAttempt_storeId_createdAt_idx" ON "RefundAttempt"("storeId", "createdAt");
ALTER TABLE "RefundAttempt" ADD CONSTRAINT "RefundAttempt_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "StoreOrder"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RefundAttempt" ADD CONSTRAINT "RefundAttempt_returnId_fkey" FOREIGN KEY ("returnId") REFERENCES "StoreReturn"("id") ON DELETE SET NULL ON UPDATE CASCADE;
