-- Step 18 (Kgosi CRM, core half): the tags the Kgosi team puts on a store
-- (Stores' Tag picker and Add tag, the Profile tag). One row per store and tag.
CREATE TABLE IF NOT EXISTS "CrmStoreTag" (
    "storeId" TEXT NOT NULL,
    "tag" TEXT NOT NULL,
    "byId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CrmStoreTag_pkey" PRIMARY KEY ("storeId", "tag")
);
CREATE INDEX IF NOT EXISTS "CrmStoreTag_tag_idx" ON "CrmStoreTag"("tag");
