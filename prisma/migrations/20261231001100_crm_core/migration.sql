-- Step 18 (Kgosi CRM, core half): staff notes on a client profile, credits
-- and refunds recorded from a profile (nothing here moves money), and the
-- team's decision on an owner's plan refund request.
CREATE TABLE IF NOT EXISTS "CrmNote" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CrmNote_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "CrmNote_storeId_createdAt_idx" ON "CrmNote"("storeId", "createdAt");

CREATE TABLE IF NOT EXISTS "CrmCredit" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "paymentNumber" INTEGER,
    "reason" TEXT NOT NULL DEFAULT '',
    "emailed" BOOLEAN NOT NULL DEFAULT false,
    "byId" TEXT NOT NULL,
    "byName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CrmCredit_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "CrmCredit_storeId_createdAt_idx" ON "CrmCredit"("storeId", "createdAt");
CREATE INDEX IF NOT EXISTS "CrmCredit_createdAt_idx" ON "CrmCredit"("createdAt");

ALTER TABLE "PlanRefundRequest" ADD COLUMN IF NOT EXISTS "decision" TEXT;
ALTER TABLE "PlanRefundRequest" ADD COLUMN IF NOT EXISTS "decidedAt" TIMESTAMP(3);
ALTER TABLE "PlanRefundRequest" ADD COLUMN IF NOT EXISTS "decidedBy" TEXT;
ALTER TABLE "PlanRefundRequest" ADD COLUMN IF NOT EXISTS "decisionNote" TEXT NOT NULL DEFAULT '';
