-- Step 11, collecting from the store (OC-settings, OC-ready, OC-collected,
-- EM-collect-ready, EM-collected): how soon a store's orders are usually
-- ready, and when the owner marked a collect order ready and collected. Only
-- the owner sets these; checkout, the order pages and the emails read them.
ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "collectionReadyIn" TEXT NOT NULL DEFAULT '';
ALTER TABLE "StoreOrder" ADD COLUMN IF NOT EXISTS "readyAt" TIMESTAMP(3);
ALTER TABLE "StoreOrder" ADD COLUMN IF NOT EXISTS "collectedAt" TIMESTAMP(3);

-- The Grocery demo collects, as GR-checkout-collect and GR-order-collect draw
-- it (only where nobody has set its collection yet).
UPDATE "Store" SET "collectionOn" = true, "collectionWhere" = '4 Example Road, Melville, Johannesburg',
  "collectionWhen" = 'Monday to Saturday, 8 AM to 5 PM', "collectionReadyIn" = 'About 2 hours'
WHERE "slug" = 'kgosi-demo-grocery' AND "isDemo" = true AND "collectionWhere" = '';
