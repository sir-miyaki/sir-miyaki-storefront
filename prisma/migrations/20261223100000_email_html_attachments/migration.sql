-- AlterTable
ALTER TABLE "EmailOutbox" ADD COLUMN     "attachments" JSONB,
ADD COLUMN     "html" TEXT;
