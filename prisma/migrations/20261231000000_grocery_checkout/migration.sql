-- Step 8, Grocery checkout: delivery times (GN-slot), discount codes
-- (GR-checkout-code), and what an order keeps of them. The demo Grocery store
-- gets the times and the code its drawings show. Safe to re-run.
ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "slotCutoffMinute" INTEGER;
ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "slotClosedDays" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Store" ADD COLUMN IF NOT EXISTS "slotArea" TEXT NOT NULL DEFAULT '';

ALTER TABLE "StoreOrder" ADD COLUMN IF NOT EXISTS "slotDate" TEXT;
ALTER TABLE "StoreOrder" ADD COLUMN IF NOT EXISTS "slotId" TEXT;
ALTER TABLE "StoreOrder" ADD COLUMN IF NOT EXISTS "slotStartMinute" INTEGER;
ALTER TABLE "StoreOrder" ADD COLUMN IF NOT EXISTS "slotEndMinute" INTEGER;
ALTER TABLE "StoreOrder" ADD COLUMN IF NOT EXISTS "collect" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "StoreOrder" ADD COLUMN IF NOT EXISTS "discountCode" TEXT;
ALTER TABLE "StoreOrder" ADD COLUMN IF NOT EXISTS "discountCents" INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS "StoreOrder_storeId_slotDate_idx" ON "StoreOrder"("storeId", "slotDate");

CREATE TABLE IF NOT EXISTS "DeliverySlot" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "startMinute" INTEGER NOT NULL,
    "endMinute" INTEGER NOT NULL,
    "capacity" INTEGER NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "DeliverySlot_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DeliverySlot_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "DeliverySlot_storeId_idx" ON "DeliverySlot"("storeId");

CREATE TABLE IF NOT EXISTS "DiscountCode" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "percentOff" INTEGER NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMP(3),
    "usesPerEmail" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DiscountCode_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "DiscountCode_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX IF NOT EXISTS "DiscountCode_storeId_code_key" ON "DiscountCode"("storeId", "code");

-- The demo store, as GN-slot draws it: 08:00 to 18:00 in two-hour times,
-- order by 11:00 for the same day, no Sundays; GR-checkout-code's WELCOME10.
UPDATE "Store" SET "slotCutoffMinute" = 660, "slotClosedDays" = '0', "slotArea" = 'Johannesburg' WHERE "slug" = 'kgosi-demo-grocery' AND "slotCutoffMinute" IS NULL;
INSERT INTO "DeliverySlot" ("id","storeId","startMinute","endMinute","capacity","sortOrder") SELECT 'demo_grocery_slot_08', "id", 480, 600, 10, 0 FROM "Store" WHERE "slug" = 'kgosi-demo-grocery' ON CONFLICT DO NOTHING;
INSERT INTO "DeliverySlot" ("id","storeId","startMinute","endMinute","capacity","sortOrder") SELECT 'demo_grocery_slot_10', "id", 600, 720, 10, 1 FROM "Store" WHERE "slug" = 'kgosi-demo-grocery' ON CONFLICT DO NOTHING;
INSERT INTO "DeliverySlot" ("id","storeId","startMinute","endMinute","capacity","sortOrder") SELECT 'demo_grocery_slot_12', "id", 720, 840, 10, 2 FROM "Store" WHERE "slug" = 'kgosi-demo-grocery' ON CONFLICT DO NOTHING;
INSERT INTO "DeliverySlot" ("id","storeId","startMinute","endMinute","capacity","sortOrder") SELECT 'demo_grocery_slot_14', "id", 840, 960, 10, 3 FROM "Store" WHERE "slug" = 'kgosi-demo-grocery' ON CONFLICT DO NOTHING;
INSERT INTO "DeliverySlot" ("id","storeId","startMinute","endMinute","capacity","sortOrder") SELECT 'demo_grocery_slot_16', "id", 960, 1080, 10, 4 FROM "Store" WHERE "slug" = 'kgosi-demo-grocery' ON CONFLICT DO NOTHING;
INSERT INTO "DiscountCode" ("id","storeId","code","percentOff","usesPerEmail") SELECT 'demo_grocery_welcome10', "id", 'WELCOME10', 10, 1 FROM "Store" WHERE "slug" = 'kgosi-demo-grocery' ON CONFLICT DO NOTHING;
