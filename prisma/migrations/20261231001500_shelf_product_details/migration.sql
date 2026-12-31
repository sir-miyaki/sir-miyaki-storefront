-- Step 16: a Categories store's product page (HD-product): the Size and
-- weight rows, Made of, Care, the delivery box's line and the size drawing.
-- All default to empty, so every existing store looks as before.
ALTER TABLE "StoreProduct" ADD COLUMN "specs" TEXT[] DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "StoreProduct" ADD COLUMN "madeOf" TEXT NOT NULL DEFAULT '';
ALTER TABLE "StoreProduct" ADD COLUMN "care" TEXT NOT NULL DEFAULT '';
ALTER TABLE "StoreProduct" ADD COLUMN "deliveryLine" TEXT NOT NULL DEFAULT '';
ALTER TABLE "StoreProduct" ADD COLUMN "sizeDrawing" TEXT NOT NULL DEFAULT '';
ALTER TABLE "StoreProduct" ADD COLUMN "goesWith" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- The Home decor demo's vase, as HD-product draws it. Care has no drawn
-- words (its row is drawn closed): a plain stand-in, listed in the report.
UPDATE "StoreProduct" SET
  "specs" = ARRAY['Height|32 cm','Width|16 cm','Opening|7 cm','Weight|1.4 kg'],
  "madeOf" = 'Stoneware clay, matte outside and glazed inside. Each one is made by hand, so the dots differ a little.',
  "care" = 'Wipe with a damp cloth.',
  "deliveryLine" = 'Arrives in 2 to 4 working days in Gauteng, packed in recycled paper so it does not break.',
  "sizeDrawing" = 'vase',
  "goesWith" = ARRAY['ring-vase','dried-palm-leaves-in-vase','ceramic-shapes-set-of-5']
WHERE "id" = 'demo_home_decor_textured-stoneware-vase';
