-- Step 16: two Home decor demo products had ids longer than the 40
-- characters every bag, wishlist and checkout check allows, so they could
-- not be put in the bag. They get shorter ids; their set rows, sizes and any
-- other row that points at them follow (ON UPDATE CASCADE).
UPDATE "StoreProduct" SET "id" = 'demo_home_decor_palm-leaves-in-vase' WHERE "id" = 'demo_home_decor_dried-palm-leaves-in-vase';
UPDATE "StoreProduct" SET "id" = 'demo_home_decor_cushion-covers-set-of-3' WHERE "id" = 'demo_home_decor_linen-cushion-covers-set-of-3';
