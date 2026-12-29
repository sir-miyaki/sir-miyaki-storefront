-- Back-in-stock asks from shoppers (GR-product-notify, EM-back-in-stock).
CREATE TABLE "StoreRestockRequest" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    CONSTRAINT "StoreRestockRequest_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "StoreRestockRequest_productId_sentAt_idx" ON "StoreRestockRequest"("productId", "sentAt");
CREATE INDEX "StoreRestockRequest_storeId_idx" ON "StoreRestockRequest"("storeId");
-- One open ask per email and product.
CREATE UNIQUE INDEX "StoreRestockRequest_open_key" ON "StoreRestockRequest"("productId", "email") WHERE "sentAt" IS NULL;
ALTER TABLE "StoreRestockRequest" ADD CONSTRAINT "StoreRestockRequest_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "StoreRestockRequest" ADD CONSTRAINT "StoreRestockRequest_productId_fkey" FOREIGN KEY ("productId") REFERENCES "StoreProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;
