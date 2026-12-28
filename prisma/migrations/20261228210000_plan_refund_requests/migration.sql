-- FH-reason: why an owner cancels (optional). FH-refund: an owner's request
-- for a refund of one plan payment; a Kgosi admin sends the money later.
ALTER TABLE "StoreSubscription" ADD COLUMN "cancelReason" TEXT;
ALTER TABLE "StoreSubscription" ADD COLUMN "cancelNote" TEXT;

CREATE TABLE "PlanRefundRequest" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "requestedBy" TEXT NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanRefundRequest_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PlanRefundRequest_paymentId_key" ON "PlanRefundRequest"("paymentId");
CREATE INDEX "PlanRefundRequest_storeId_createdAt_idx" ON "PlanRefundRequest"("storeId", "createdAt");

ALTER TABLE "PlanRefundRequest" ADD CONSTRAINT "PlanRefundRequest_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PlanRefundRequest" ADD CONSTRAINT "PlanRefundRequest_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "PlanPayment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
