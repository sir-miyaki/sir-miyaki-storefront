-- Paystack's own refund id, when its first answer carried one, so a later
-- check matches that exact refund in Paystack's list.
ALTER TABLE "RefundAttempt" ADD COLUMN "providerRefId" TEXT;
