-- Step 15 (store help, policies and store states): the contact page's own
-- details (GR-contact), the delivery area and the fresh-food returns window
-- (GR-shipping, GR-faq), and the POPIA requests shoppers send (GR-data).
ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "contactPhone" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "contactHours" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "contactAddress" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "deliveryArea" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "returnsWindowHours" INTEGER NOT NULL DEFAULT 24;

CREATE TABLE IF NOT EXISTS "StorePopiaRequest" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "email" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "StorePopiaRequest_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "StorePopiaRequest_storeId_number_key" ON "StorePopiaRequest"("storeId", "number");
DO $$ BEGIN
  ALTER TABLE "StorePopiaRequest" ADD CONSTRAINT "StorePopiaRequest_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- The Grocery demo's own details, as GR-contact and GR-shipping draw them.
UPDATE "Store" SET "contactPhone" = '+27 11 000 0000', "contactHours" = 'Mon to Fri · 09:00 to 17:00 SAST', "contactAddress" = '12 Example Street, Johannesburg', "deliveryArea" = 'Johannesburg and Pretoria'
WHERE "slug" = 'kgosi-demo-grocery' AND "contactPhone" = '';
