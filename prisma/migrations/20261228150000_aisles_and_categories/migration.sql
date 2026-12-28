-- Build step 5: aisles (Grocery) and categories (every other store), designs
-- CT-list, CT-edit, CT-product and CT-list-categories (approved). Each store's
-- groups get their own rows with an order and sub-groups; products point at them.
-- AlterTable
ALTER TABLE "StoreProduct" ADD COLUMN     "categoryId" TEXT,
ADD COLUMN     "featured" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "soldBy" TEXT NOT NULL DEFAULT 'each',
ADD COLUMN     "subCategoryId" TEXT;

-- CreateTable
CREATE TABLE "StoreCategory" (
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
CREATE TABLE "StoreSubCategory" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "StoreSubCategory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StoreCategory_storeId_sortOrder_idx" ON "StoreCategory"("storeId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "StoreCategory_storeId_name_key" ON "StoreCategory"("storeId", "name");

-- CreateIndex
CREATE INDEX "StoreSubCategory_categoryId_sortOrder_idx" ON "StoreSubCategory"("categoryId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "StoreSubCategory_categoryId_name_key" ON "StoreSubCategory"("categoryId", "name");

-- CreateIndex
CREATE INDEX "StoreProduct_categoryId_idx" ON "StoreProduct"("categoryId");

-- AddForeignKey
ALTER TABLE "StoreProduct" ADD CONSTRAINT "StoreProduct_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "StoreCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreProduct" ADD CONSTRAINT "StoreProduct_subCategoryId_fkey" FOREIGN KEY ("subCategoryId") REFERENCES "StoreSubCategory"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreCategory" ADD CONSTRAINT "StoreCategory_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreSubCategory" ADD CONSTRAINT "StoreSubCategory_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "StoreCategory"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Keep every store's current categories: one row per distinct name a store
-- already uses, in the order shoppers first meet it today (the store's shelf
-- order), and each product linked to its row. "category" keeps the name.
INSERT INTO "StoreCategory" ("id", "storeId", "name", "sortOrder", "updatedAt")
SELECT 'cat' || substr(md5(f."storeId" || '/' || f.name), 1, 22), f."storeId", f.name,
       (ROW_NUMBER() OVER (PARTITION BY f."storeId" ORDER BY f.first_pos) - 1)::int, CURRENT_TIMESTAMP
FROM (
  SELECT p."storeId", btrim(p.category) AS name,
         MIN(ARRAY[p."sortOrder"::bigint, extract(epoch FROM p."createdAt")::bigint]) AS first_pos
  FROM "StoreProduct" p
  WHERE btrim(p.category) <> ''
  GROUP BY p."storeId", btrim(p.category)
) f
ON CONFLICT ("storeId", name) DO NOTHING;

UPDATE "StoreProduct" p
SET "categoryId" = c.id, category = c.name
FROM "StoreCategory" c
WHERE p."categoryId" IS NULL AND c."storeId" = p."storeId" AND c.name = btrim(p.category);
