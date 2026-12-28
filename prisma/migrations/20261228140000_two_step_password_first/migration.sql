-- Turning two-step sign-in on asks for the password first (OS-2fa-password,
-- approved 28 Dec): when that password was given.
ALTER TABLE "kgosi_two_factor" ADD COLUMN "startedAt" TIMESTAMP(3);
