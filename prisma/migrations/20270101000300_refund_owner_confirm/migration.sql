-- A cancel whose PayFast refund answer is unclear can be finished by the
-- owner's "I refunded in PayFast" (Tshepo, 1 Jan 2027: "Yes").
ALTER TABLE "RefundAttempt" ADD COLUMN "reason" TEXT;
ALTER TABLE "RefundAttempt" ADD COLUMN "confirmedByUserId" TEXT;
