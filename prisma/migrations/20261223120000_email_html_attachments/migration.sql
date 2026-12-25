-- AlterTable
ALTER TABLE "EmailOutbox" ADD COLUMN     "attachments" JSONB,
ADD COLUMN     "dedupeKey" TEXT,
ADD COLUMN     "html" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "EmailOutbox_dedupeKey_key" ON "EmailOutbox"("dedupeKey");
