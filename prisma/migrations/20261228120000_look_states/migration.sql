-- Settings, Look: the "Your dashboard" switch and the store's own logo.
ALTER TABLE "Store" ADD COLUMN "dashboardStoreColours" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "StoreLogo" (
    "storeId" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "bytes" BYTEA NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StoreLogo_pkey" PRIMARY KEY ("storeId")
);

ALTER TABLE "StoreLogo" ADD CONSTRAINT "StoreLogo_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
