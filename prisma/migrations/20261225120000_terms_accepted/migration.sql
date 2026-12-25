-- When an owner agreed to the Kgosi terms and privacy policy on sign-up (FA-details).
ALTER TABLE "kgosi_user" ADD COLUMN "termsAcceptedAt" TIMESTAMP(3);
