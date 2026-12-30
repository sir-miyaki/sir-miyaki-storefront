-- Step 10, order tracking (FE-send, GR/ST/BT/BK-track, EM-shipped,
-- EM-delivered): when the owner marked the order sent, with which courier and
-- tracking number, and when they marked it delivered. Only the owner sets
-- these, from the order page; the shopper's track page reads them.
ALTER TABLE "StoreOrder" ADD COLUMN IF NOT EXISTS "sentAt" TIMESTAMP(3);
ALTER TABLE "StoreOrder" ADD COLUMN IF NOT EXISTS "courier" TEXT;
ALTER TABLE "StoreOrder" ADD COLUMN IF NOT EXISTS "trackingNumber" TEXT;
ALTER TABLE "StoreOrder" ADD COLUMN IF NOT EXISTS "deliveredAt" TIMESTAMP(3);
