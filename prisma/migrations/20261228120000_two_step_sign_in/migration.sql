-- Two-step sign-in for store owners (Settings, Security; build plan step 4).
ALTER TABLE "kgosi_user" ADD COLUMN "twoFactorEnabled" BOOLEAN DEFAULT false;

CREATE TABLE "kgosi_two_factor" (
    "id" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "backupCodes" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "verified" BOOLEAN DEFAULT true,
    "failedVerificationCount" INTEGER DEFAULT 0,
    "lockedUntil" TIMESTAMP(3),
    "enabledAt" TIMESTAMP(3),
    "lastTotpStep" INTEGER,

    CONSTRAINT "kgosi_two_factor_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "kgosi_two_factor_userId_idx" ON "kgosi_two_factor"("userId");
CREATE INDEX "kgosi_two_factor_secret_idx" ON "kgosi_two_factor"("secret");

ALTER TABLE "kgosi_two_factor" ADD CONSTRAINT "kgosi_two_factor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "kgosi_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
