-- A cancelled paid plan keeps its store open until the end of the month the
-- owner paid for (decided 13 Dec 2026). Each charge records that moment here.
ALTER TABLE "StoreSubscription" ADD COLUMN "paidUntil" TIMESTAMP(3);
-- When a cancelled plan's store was put on hold because the plan ran out, so
-- a store a Kgosi admin reopens afterwards stays open.
ALTER TABLE "StoreSubscription" ADD COLUMN "planEndHeldAt" TIMESTAMP(3);

-- Plans already paying: the month they are in now ends at midnight (South
-- African time) on the next monthly anniversary of the date their trial ended.
-- Dates are South African calendar days, as in lib/billing.ts paidMonthEnd;
-- adding months to a date keeps to the last day of a shorter month, also as
-- there. kgosi.shop has no live paying stores yet, so cancelled plans are left
-- to the trial-end rule.
WITH base AS (
  SELECT
    "id",
    (COALESCE("trialEndsAt", "createdAt" + interval '14 days') + interval '2 hours')::date AS a,
    (now() AT TIME ZONE 'UTC' + interval '2 hours')::date AS r
  FROM "StoreSubscription"
  WHERE "status" = 'active' AND "complimentary" = false
),
m AS (
  SELECT
    "id",
    a,
    r,
    ((EXTRACT(YEAR FROM r) - EXTRACT(YEAR FROM a)) * 12 + (EXTRACT(MONTH FROM r) - EXTRACT(MONTH FROM a)))::int AS n
  FROM base
  WHERE r >= a
)
UPDATE "StoreSubscription" AS s
SET "paidUntil" = (
  m.a + make_interval(months => CASE WHEN m.a + make_interval(months => m.n) > m.r THEN m.n ELSE m.n + 1 END)
) - interval '2 hours'
FROM m
WHERE s."id" = m."id";
