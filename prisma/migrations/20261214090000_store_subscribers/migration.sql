-- Per-store mailing lists: shoppers who joined a store's "The list" band.
CREATE TABLE "StoreSubscriber" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "unsubscribedAt" TIMESTAMP(3),
    CONSTRAINT "StoreSubscriber_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "StoreSubscriber_storeId_email_key" ON "StoreSubscriber"("storeId", "email");
CREATE INDEX "StoreSubscriber_storeId_createdAt_idx" ON "StoreSubscriber"("storeId", "createdAt");
ALTER TABLE "StoreSubscriber" ADD CONSTRAINT "StoreSubscriber_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
