-- Store visits counted without cookies (build plan step 3, FO-visits).
CREATE TABLE "StoreVisitDay" (
    "storeId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "StoreVisitDay_pkey" PRIMARY KEY ("storeId","day")
);

-- Today's tags only; the day's secret is kept in process memory, never here.
CREATE TABLE "StoreVisitTag" (
    "tag" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    CONSTRAINT "StoreVisitTag_pkey" PRIMARY KEY ("tag")
);

CREATE INDEX "StoreVisitTag_day_idx" ON "StoreVisitTag"("day");

CREATE INDEX "StoreVisitTag_storeId_day_idx" ON "StoreVisitTag"("storeId", "day");

ALTER TABLE "StoreVisitDay" ADD CONSTRAINT "StoreVisitDay_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "StoreVisitTag" ADD CONSTRAINT "StoreVisitTag_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
