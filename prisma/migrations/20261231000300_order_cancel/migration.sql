-- OR-cancel: an owner cancels a paid order; the refund it owes is recorded.
ALTER TABLE "StoreOrder" ADD COLUMN "cancelledAt" TIMESTAMP(3),
ADD COLUMN "cancelReason" TEXT,
ADD COLUMN "refundCents" INTEGER,
ADD COLUMN "refundState" TEXT;
