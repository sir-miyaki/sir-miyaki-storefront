-- Step 18 (Kgosi CRM): the audit log (CA-audit-full). Every CRM write, and
-- every sensitive read, adds one row here in the same transaction. Rows can
-- never be changed or removed: a trigger refuses UPDATE, DELETE and TRUNCATE.
CREATE TABLE IF NOT EXISTS "crm_audit_entry" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "actorRole" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "storeId" TEXT,
    "item" TEXT NOT NULL,
    "before" TEXT NOT NULL DEFAULT '',
    "after" TEXT NOT NULL DEFAULT '',
    "userAgent" TEXT NOT NULL DEFAULT '',
    "ipMasked" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "crm_audit_entry_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "crm_audit_entry_createdAt_idx" ON "crm_audit_entry"("createdAt");
CREATE INDEX IF NOT EXISTS "crm_audit_entry_category_createdAt_idx" ON "crm_audit_entry"("category", "createdAt");
CREATE INDEX IF NOT EXISTS "crm_audit_entry_actorId_createdAt_idx" ON "crm_audit_entry"("actorId", "createdAt");
CREATE INDEX IF NOT EXISTS "crm_audit_entry_storeId_createdAt_idx" ON "crm_audit_entry"("storeId", "createdAt");

CREATE OR REPLACE FUNCTION crm_audit_entry_refuse_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'crm_audit_entry rows cannot be changed or deleted';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS crm_audit_entry_no_update ON "crm_audit_entry";
CREATE TRIGGER crm_audit_entry_no_update BEFORE UPDATE OR DELETE ON "crm_audit_entry"
  FOR EACH ROW EXECUTE FUNCTION crm_audit_entry_refuse_change();
DROP TRIGGER IF EXISTS crm_audit_entry_no_truncate ON "crm_audit_entry";
CREATE TRIGGER crm_audit_entry_no_truncate BEFORE TRUNCATE ON "crm_audit_entry"
  FOR EACH STATEMENT EXECUTE FUNCTION crm_audit_entry_refuse_change();
