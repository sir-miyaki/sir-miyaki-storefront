-- The plan in force before the owner's plan change switched, its price and the
-- day it ended, so a late, verified notice for a payment at the old price is
-- still recorded for the old plan's month (lib/shop/itn.ts).
ALTER TABLE "StoreSubscription" ADD COLUMN "previousPlan" TEXT;
ALTER TABLE "StoreSubscription" ADD COLUMN "previousAmountCents" INTEGER;
ALTER TABLE "StoreSubscription" ADD COLUMN "previousPlanUntil" TIMESTAMP(3);
