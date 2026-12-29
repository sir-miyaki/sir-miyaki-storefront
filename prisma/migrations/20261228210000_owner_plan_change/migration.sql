-- The owner's own plan change (FG-pick, FG-confirm): the new plan and the day
-- it takes effect, the day of the next payment.
ALTER TABLE "StoreSubscription" ADD COLUMN "nextPlan" TEXT;
ALTER TABLE "StoreSubscription" ADD COLUMN "nextPlanFrom" TIMESTAMP(3);
ALTER TABLE "StoreSubscription" ADD COLUMN "planChangedAt" TIMESTAMP(3);
