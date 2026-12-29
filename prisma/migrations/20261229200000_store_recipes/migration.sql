-- CreateTable
CREATE TABLE "StoreRecipe" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "summary" TEXT NOT NULL DEFAULT '',
    "tag" TEXT NOT NULL DEFAULT '',
    "minutes" INTEGER NOT NULL,
    "serves" INTEGER NOT NULL,
    "difficulty" TEXT NOT NULL DEFAULT '',
    "imageUrl" TEXT,
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "steps" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoreRecipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreRecipeIngredient" (
    "id" TEXT NOT NULL,
    "recipeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "amount" TEXT NOT NULL DEFAULT '',
    "productId" TEXT,
    "qty" INTEGER NOT NULL DEFAULT 1,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "StoreRecipeIngredient_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "StoreRecipe_storeId_sortOrder_idx" ON "StoreRecipe"("storeId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "StoreRecipe_storeId_slug_key" ON "StoreRecipe"("storeId", "slug");

-- CreateIndex
CREATE INDEX "StoreRecipeIngredient_recipeId_sortOrder_idx" ON "StoreRecipeIngredient"("recipeId", "sortOrder");

-- CreateIndex
CREATE INDEX "StoreRecipeIngredient_productId_idx" ON "StoreRecipeIngredient"("productId");

-- AddForeignKey
ALTER TABLE "StoreRecipe" ADD CONSTRAINT "StoreRecipe_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreRecipeIngredient" ADD CONSTRAINT "StoreRecipeIngredient_recipeId_fkey" FOREIGN KEY ("recipeId") REFERENCES "StoreRecipe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreRecipeIngredient" ADD CONSTRAINT "StoreRecipeIngredient_productId_fkey" FOREIGN KEY ("productId") REFERENCES "StoreProduct"("id") ON DELETE SET NULL ON UPDATE CASCADE;

