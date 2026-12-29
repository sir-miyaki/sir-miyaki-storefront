-- Step 7: shopper accounts, separate for each store (shopper, its sessions and its reset links).
-- CreateTable
CREATE TABLE "shopper" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "firstName" TEXT NOT NULL,
    "lastName" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "newsOptIn" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shopper_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shopper_session" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "shopperId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "shopper_session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "shopper_reset_token" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "shopperId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shopper_reset_token_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "shopper_storeId_email_key" ON "shopper"("storeId", "email");

-- CreateIndex
CREATE UNIQUE INDEX "shopper_session_tokenHash_key" ON "shopper_session"("tokenHash");

-- CreateIndex
CREATE INDEX "shopper_session_shopperId_idx" ON "shopper_session"("shopperId");

-- CreateIndex
CREATE INDEX "shopper_session_expiresAt_idx" ON "shopper_session"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "shopper_reset_token_tokenHash_key" ON "shopper_reset_token"("tokenHash");

-- CreateIndex
CREATE INDEX "shopper_reset_token_shopperId_idx" ON "shopper_reset_token"("shopperId");

-- AddForeignKey
ALTER TABLE "shopper" ADD CONSTRAINT "shopper_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopper_session" ADD CONSTRAINT "shopper_session_shopperId_fkey" FOREIGN KEY ("shopperId") REFERENCES "shopper"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "shopper_reset_token" ADD CONSTRAINT "shopper_reset_token_shopperId_fkey" FOREIGN KEY ("shopperId") REFERENCES "shopper"("id") ON DELETE CASCADE ON UPDATE CASCADE;

