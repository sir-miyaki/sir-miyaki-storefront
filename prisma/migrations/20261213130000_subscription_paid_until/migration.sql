-- A cancelled paid plan keeps its store open until the end of the month the
-- owner paid for (decided 13 Dec 2026). Each charge records that day here.
ALTER TABLE "StoreSubscription" ADD COLUMN "paidUntil" TIMESTAMP(3);

-- Plans already paying: the month they are in now ends on the next monthly
-- anniversary of the day their trial ended.
UPDATE "StoreSubscription"
SET "paidUntil" = "trialEndsAt" + make_interval(
  months => (
    (EXTRACT(YEAR FROM age(now(), "trialEndsAt")) * 12 + EXTRACT(MONTH FROM age(now(), "trialEndsAt")))::int + 1
  )
)
WHERE "status" = 'active' AND "complimentary" = false AND "trialEndsAt" IS NOT NULL AND "trialEndsAt" <= now();
