-- Step 16: the Pet supplies demo's parts (PT-home, PT-shop, PT-product,
-- PT-bag, PT-buyagain). Every new column has a default that keeps every
-- existing store, product and order as before.

-- How much one pack weighs, in grams (the "R78.43 per kg" line, worked out
-- on the server from the price), the product page's own kicker ("Dog food"),
-- its crumb's last words ("Adult dog food"), the line with the paw ("Suits
-- adult dogs, 1 to 7 years, all sizes.") and how often a reorder reminder
-- comes, in weeks (null: the product offers none).
ALTER TABLE "StoreProduct" ADD COLUMN "packGrams" INTEGER;
ALTER TABLE "StoreProduct" ADD COLUMN "pageKicker" TEXT NOT NULL DEFAULT '';
ALTER TABLE "StoreProduct" ADD COLUMN "crumbName" TEXT NOT NULL DEFAULT '';
ALTER TABLE "StoreProduct" ADD COLUMN "suits" TEXT NOT NULL DEFAULT '';
ALTER TABLE "StoreProduct" ADD COLUMN "remindWeeks" INTEGER;

-- A bag size's weight in grams ("7 kg · R78.43 per kg" in the bag).
ALTER TABLE "StoreProductSize" ADD COLUMN "grams" INTEGER;

-- What the shopper picked on PT-product for the line: "If this size sells
-- out" ("swap" or "leave"; "" when the product asks nothing) and "Remind me
-- to reorder".
ALTER TABLE "StoreOrderLine" ADD COLUMN "ifSoldOut" TEXT NOT NULL DEFAULT '';
ALTER TABLE "StoreOrderLine" ADD COLUMN "remind" BOOLEAN NOT NULL DEFAULT false;
