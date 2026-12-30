-- Step 8, Grocery buy again (GN-buyagain): an order remembers the shopper who
-- placed it while signed in to its store. Set on the server from the session at
-- checkout only; older orders stay unlinked (an email alone proves nothing).
-- Deleting the account unlinks its orders; the store keeps them.
ALTER TABLE "StoreOrder" ADD COLUMN IF NOT EXISTS "shopperId" TEXT;

CREATE INDEX IF NOT EXISTS "StoreOrder_shopperId_createdAt_idx" ON "StoreOrder"("shopperId", "createdAt");

DO $$ BEGIN
  ALTER TABLE "StoreOrder" ADD CONSTRAINT "StoreOrder_shopperId_fkey" FOREIGN KEY ("shopperId") REFERENCES "shopper"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
