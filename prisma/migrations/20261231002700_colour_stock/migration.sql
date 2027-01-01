-- PH-bag (step 16): a colour can have its own stock, under the size's or the
-- product's (null: none of its own). The Phone accessories demo's mustard
-- slim matte case is sold out, as PH-bag draws it; sage stays in stock.
ALTER TABLE "StoreProductColour" ADD COLUMN "stock" INTEGER;

UPDATE "StoreProductColour" SET "stock" = 0 WHERE "id" = 'demo_phone_matte_mustard';
