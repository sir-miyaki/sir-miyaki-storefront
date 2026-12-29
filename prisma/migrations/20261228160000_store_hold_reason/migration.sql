-- Why a store is on hold, so a plan payment reopens only a store held for
-- that unpaid charge, not one a Kgosi admin held.
ALTER TABLE "Store" ADD COLUMN "holdReason" TEXT;
UPDATE "Store" s SET "holdReason" = 'plan_unpaid' FROM "StoreSubscription" sub
  WHERE sub."storeId" = s."id" AND s."status" = 'on_hold' AND sub."failHeldAt" IS NOT NULL;
