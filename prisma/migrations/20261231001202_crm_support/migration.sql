-- Step 18 (Kgosi CRM): store owners' questions and Kgosi's replies (CP-inbox).
CREATE TABLE IF NOT EXISTS "support_question" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "askedById" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "answeredAt" TIMESTAMP(3),
    CONSTRAINT "support_question_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "support_question_status_createdAt_idx" ON "support_question"("status", "createdAt");
CREATE INDEX IF NOT EXISTS "support_question_storeId_createdAt_idx" ON "support_question"("storeId", "createdAt");
DO $$ BEGIN
  ALTER TABLE "support_question" ADD CONSTRAINT "support_question_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS "support_reply" (
    "id" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "authorRole" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "support_reply_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "support_reply_questionId_createdAt_idx" ON "support_reply"("questionId", "createdAt");
DO $$ BEGIN
  ALTER TABLE "support_reply" ADD CONSTRAINT "support_reply_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "support_question"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
