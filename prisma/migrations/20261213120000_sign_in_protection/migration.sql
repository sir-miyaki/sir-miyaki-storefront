-- Sign-in protection: Better Auth's rate limits move from memory to the
-- database, and failed sign-ins are counted per account (hashed email only).

-- CreateTable
CREATE TABLE "kgosi_rate_limit" (
    "id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "count" INTEGER NOT NULL,
    "lastRequest" BIGINT NOT NULL,

    CONSTRAINT "kgosi_rate_limit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "kgosi_login_failure" (
    "id" TEXT NOT NULL,
    "emailHash" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "kgosi_login_failure_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "kgosi_rate_limit_key_key" ON "kgosi_rate_limit"("key");

-- CreateIndex
CREATE INDEX "kgosi_login_failure_emailHash_createdAt_idx" ON "kgosi_login_failure"("emailHash", "createdAt");
