-- The email sender (lib/email/send.ts).
ALTER TABLE "EmailOutbox" ADD COLUMN "sendAttempts" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "EmailOutbox" ADD COLUMN "sendingUntil" TIMESTAMP(3);
ALTER TABLE "EmailOutbox" ADD COLUMN "providerId" TEXT;
ALTER TABLE "EmailOutbox" ADD COLUMN "failedAt" TIMESTAMP(3);
ALTER TABLE "EmailOutbox" ADD COLUMN "lastError" TEXT;
CREATE INDEX "EmailOutbox_sentAt_failedAt_sendAfter_idx" ON "EmailOutbox"("sentAt", "failedAt", "sendAfter");
