-- EM-new-signin: the devices each person has completed a sign-in on.
CREATE TABLE "kgosi_signin_device" (
    "userId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "kgosi_signin_device_pkey" PRIMARY KEY ("userId","label")
);
ALTER TABLE "kgosi_signin_device" ADD CONSTRAINT "kgosi_signin_device_userId_fkey" FOREIGN KEY ("userId") REFERENCES "kgosi_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;
