-- Each monthly Kgosi plan payment PayFast confirms, so the owner's Plan tab
-- can list it with its invoice and receipt (build plan step 2, FP-billing).
CREATE TABLE "PlanPayment" (
    "id" TEXT NOT NULL,
    "number" SERIAL NOT NULL,
    "storeId" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "pfPaymentId" TEXT NOT NULL,
    "refundDue" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlanPayment_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PlanPayment_number_key" ON "PlanPayment"("number");
CREATE UNIQUE INDEX "PlanPayment_pfPaymentId_key" ON "PlanPayment"("pfPaymentId");
CREATE INDEX "PlanPayment_storeId_paidAt_idx" ON "PlanPayment"("storeId", "paidAt");

ALTER TABLE "PlanPayment" ADD CONSTRAINT "PlanPayment_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
