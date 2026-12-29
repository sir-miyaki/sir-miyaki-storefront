-- Build step 5: aisles (Grocery) and categories (every other store), designs
-- CT-list, CT-edit, CT-product and CT-list-categories (approved). Each store's
-- groups get their own rows with an order and sub-groups; products point at them.
-- Every statement is guarded so the whole file can run twice.
-- AlterTable
ALTER TABLE "StoreProduct" ADD COLUMN IF NOT EXISTS "categoryId" TEXT,
ADD COLUMN IF NOT EXISTS "featured" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN IF NOT EXISTS "soldBy" TEXT NOT NULL DEFAULT 'each',
ADD COLUMN IF NOT EXISTS "subCategoryId" TEXT;

-- CreateTable
CREATE TABLE IF NOT EXISTS "StoreCategory" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "icon" TEXT NOT NULL DEFAULT 'category',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "showInBar" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreCategory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE IF NOT EXISTS "StoreSubCategory" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "StoreSubCategory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StoreCategory_storeId_sortOrder_idx" ON "StoreCategory"("storeId", "sortOrder");

-- CreateIndex: one aisle per name per store, whatever its case ("Tops" and "tops" are one).
CREATE UNIQUE INDEX IF NOT EXISTS "StoreCategory_storeId_lower_name_key" ON "StoreCategory"("storeId", lower("name"));

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StoreSubCategory_categoryId_sortOrder_idx" ON "StoreSubCategory"("categoryId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "StoreSubCategory_categoryId_name_key" ON "StoreSubCategory"("categoryId", "name");

-- CreateIndex
CREATE INDEX IF NOT EXISTS "StoreProduct_categoryId_idx" ON "StoreProduct"("categoryId");

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StoreProduct_categoryId_fkey') THEN
    ALTER TABLE "StoreProduct" ADD CONSTRAINT "StoreProduct_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "StoreCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StoreProduct_subCategoryId_fkey') THEN
    ALTER TABLE "StoreProduct" ADD CONSTRAINT "StoreProduct_subCategoryId_fkey" FOREIGN KEY ("subCategoryId") REFERENCES "StoreSubCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StoreCategory_storeId_fkey') THEN
    ALTER TABLE "StoreCategory" ADD CONSTRAINT "StoreCategory_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;

-- AddForeignKey
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'StoreSubCategory_categoryId_fkey') THEN
    ALTER TABLE "StoreSubCategory" ADD CONSTRAINT "StoreSubCategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "StoreCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;


-- Keep every store's current categories: one row per name a store already
-- uses (names that differ only in case are one row), in the order shoppers
-- first meet it today. Only active products count for the order, as the
-- storefront shows only those, and ties on sortOrder go by createdAt to the
-- millisecond, as the storefront sorts. A name used only by hidden products
-- goes after the shown ones. The spelling kept is the one met first.
-- Each product is linked to its row; "category" keeps the row's name.
INSERT INTO "StoreCategory" ("id", "storeId", "name", "sortOrder", "updatedAt")
SELECT 'cat' || substr(md5(f."storeId" || '/' || f.key), 1, 22), f."storeId", f.name,
       (ROW_NUMBER() OVER (PARTITION BY f."storeId" ORDER BY f.hidden, f."sortOrder", f."createdAt", f.key) - 1)::int, CURRENT_TIMESTAMP
FROM (
  SELECT DISTINCT ON (p."storeId", lower(btrim(p.category)))
         p."storeId", lower(btrim(p.category)) AS key, btrim(p.category) AS name,
         NOT p.active AS hidden, p."sortOrder", p."createdAt"
  FROM "StoreProduct" p
  WHERE btrim(p.category) <> ''
  ORDER BY p."storeId", lower(btrim(p.category)), NOT p.active, p."sortOrder", p."createdAt", p.id
) f
ON CONFLICT ("storeId", lower("name")) DO NOTHING;

UPDATE "StoreProduct" p
SET "categoryId" = c.id, category = c.name
FROM "StoreCategory" c
WHERE p."categoryId" IS NULL AND c."storeId" = p."storeId" AND lower(c.name) = lower(btrim(p.category));
