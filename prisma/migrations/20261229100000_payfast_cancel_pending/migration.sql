-- An owner's cancel that PayFast didn't confirm (FH-done-pending): the cancel
-- email waits for PayFast's verified cancel notice.
ALTER TABLE "StoreSubscription" ADD COLUMN IF NOT EXISTS "payfastCancelPendingAt" TIMESTAMP(3);
