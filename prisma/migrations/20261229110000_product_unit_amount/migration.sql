-- Step 6: how much of a product one buys, for the price per kilo line on
-- Grocery product cards ("R180/kg", "R258/litre", "about 3 kg", "R4.94 each").
-- Grams (sold by the kilo), millilitres (by the litre) or the pack count (each).
-- Safe to re-run.
ALTER TABLE "StoreProduct" ADD COLUMN IF NOT EXISTS "unitAmount" INTEGER,
ADD COLUMN IF NOT EXISTS "unitApprox" BOOLEAN NOT NULL DEFAULT false;
