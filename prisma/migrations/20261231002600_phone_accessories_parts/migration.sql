-- Step 16: the Phone accessories demo's parts (PH-home, PH-shop,
-- PH-product, PH-bag, PH-phones). Every new column has a default that keeps
-- every existing store, product and order as before.

-- The phones a store sells for, by name, as its pick-your-phone list
-- (PH-phones' search and PH-product's "Phones it fits").
ALTER TABLE "Store" ADD COLUMN "phoneModels" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- The phones a product is made for (a case: only those; none: it fits any
-- phone and says so in fitNote, "Fits all USB-C phones"), and PH-product's
-- "Phones it fits" rows ("Demo phone A2 Plus|No, see the Plus case").
ALTER TABLE "StoreProduct" ADD COLUMN "fits" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "StoreProduct" ADD COLUMN "fitNote" TEXT NOT NULL DEFAULT '';
ALTER TABLE "StoreProduct" ADD COLUMN "fitRows" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- The phone the shopper picked for a line ("Demo phone A2"); "" for none.
ALTER TABLE "StoreOrderLine" ADD COLUMN "phone" TEXT NOT NULL DEFAULT '';
