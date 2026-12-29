-- Product photos uploaded on Add product and Edit product (FD-uploading, FD-edit).
CREATE TABLE "StoreProductPhoto" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "bytes" BYTEA NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StoreProductPhoto_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "StoreProductPhoto_storeId_idx" ON "StoreProductPhoto"("storeId");

ALTER TABLE "StoreProductPhoto" ADD CONSTRAINT "StoreProductPhoto_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
