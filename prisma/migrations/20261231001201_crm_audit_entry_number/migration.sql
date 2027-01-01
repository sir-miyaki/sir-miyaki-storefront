-- Step 18: each audit entry gets a running number, shown as its "Entry"
-- (AL-1712-0042 in CA-audit-full), and an optional note (the reason given).
-- Adding columns rewrites no row through UPDATE, so the lock trigger stays.
ALTER TABLE "crm_audit_entry" ADD COLUMN IF NOT EXISTS "number" SERIAL;
ALTER TABLE "crm_audit_entry" ADD COLUMN IF NOT EXISTS "note" TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX IF NOT EXISTS "crm_audit_entry_number_key" ON "crm_audit_entry"("number");
