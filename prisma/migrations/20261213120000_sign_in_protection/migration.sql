-- Sign-in protection: Better Auth's rate limits move from memory to the
-- database, failed sign-ins are counted per account (hashed email only), and
-- no sign-in lasts more than 30 days.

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

-- CreateIndex
CREATE INDEX "kgosi_login_failure_createdAt_idx" ON "kgosi_login_failure"("createdAt");

-- No sign-in lasts more than 30 days from when it started, however often it
-- is refreshed. Enforced in the database so every Better Auth endpoint (and
-- anything else that writes sessions) honours it. createdAt can't be moved
-- on an update, so a refresh can't reset the 30 days.
CREATE OR REPLACE FUNCTION "kgosi_session_cap_expiry"() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    NEW."createdAt" := OLD."createdAt";
  END IF;
  NEW."expiresAt" := LEAST(NEW."expiresAt", NEW."createdAt" + interval '30 days');
  RETURN NEW;
END
$$ LANGUAGE plpgsql;

CREATE TRIGGER "kgosi_session_cap_expiry"
  BEFORE INSERT OR UPDATE ON "kgosi_session"
  FOR EACH ROW EXECUTE FUNCTION "kgosi_session_cap_expiry"();
