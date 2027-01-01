-- Step 13, product reviews (RV-list, RV-one, RV-approved, RV-none,
-- GR-review-write, GR-review-sent, GA-product's reviews, EM-owner-review).
-- Only a shopper with a paid order holding the product can write one; it
-- shows on the product page once the store's owner approves it.
CREATE TABLE IF NOT EXISTS "store_review" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "shopperId" TEXT NOT NULL,
    "orderReference" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastInitial" TEXT NOT NULL DEFAULT '',
    "rating" INTEGER NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "reply" TEXT NOT NULL DEFAULT '',
    "status" TEXT NOT NULL DEFAULT 'waiting',
    "decidedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "store_review_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "store_review_rating_check" CHECK ("rating" BETWEEN 1 AND 5),
    CONSTRAINT "store_review_status_check" CHECK ("status" IN ('waiting', 'approved', 'hidden'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "store_review_shopperId_productId_key" ON "store_review"("shopperId", "productId");
CREATE INDEX IF NOT EXISTS "store_review_storeId_status_createdAt_idx" ON "store_review"("storeId", "status", "createdAt");
CREATE INDEX IF NOT EXISTS "store_review_productId_status_createdAt_idx" ON "store_review"("productId", "status", "createdAt");

ALTER TABLE "store_review" ADD CONSTRAINT "store_review_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "store_review" ADD CONSTRAINT "store_review_productId_fkey" FOREIGN KEY ("productId") REFERENCES "StoreProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "store_review" ADD CONSTRAINT "store_review_shopperId_fkey" FOREIGN KEY ("shopperId") REFERENCES "shopper"("id") ON DELETE CASCADE ON UPDATE CASCADE;
