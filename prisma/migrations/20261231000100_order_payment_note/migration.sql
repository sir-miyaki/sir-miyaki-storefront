-- Step 8 review: payment problems kept on the order for the owner (a paid
-- order in a full delivery time, a one-use code paid twice, a payment for a
-- cancelled order). Safe to re-run.
ALTER TABLE "StoreOrder" ADD COLUMN IF NOT EXISTS "paymentNote" TEXT;
