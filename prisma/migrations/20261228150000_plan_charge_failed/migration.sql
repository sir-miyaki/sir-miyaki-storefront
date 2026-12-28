-- A failed plan charge keeps the store open; it goes on hold 10 days after the
-- first failed try with no payment (OS-plan-failed, approved 18 Dec).
ALTER TABLE "StoreSubscription" ADD COLUMN "chargeFailedAt" TIMESTAMP(3);
ALTER TABLE "StoreSubscription" ADD COLUMN "failHeldAt" TIMESTAMP(3);
