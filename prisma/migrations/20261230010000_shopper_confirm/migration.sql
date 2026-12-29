-- Step 7 (approved 29 Dec): sign-up confirms the email before the account can sign in.
-- AlterTable
ALTER TABLE "shopper" ADD COLUMN "confirmedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "shopper_confirm_token" (
    "id" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "shopperId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "shopper_confirm_token_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "shopper_confirm_token_tokenHash_key" ON "shopper_confirm_token"("tokenHash");

-- CreateIndex
CREATE INDEX "shopper_confirm_token_shopperId_idx" ON "shopper_confirm_token"("shopperId");

-- AddForeignKey
ALTER TABLE "shopper_confirm_token" ADD CONSTRAINT "shopper_confirm_token_shopperId_fkey" FOREIGN KEY ("shopperId") REFERENCES "shopper"("id") ON DELETE CASCADE ON UPDATE CASCADE;
