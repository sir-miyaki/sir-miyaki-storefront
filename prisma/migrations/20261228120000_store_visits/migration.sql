-- Store visits counted without cookies (build plan step 3, FO-visits).
CREATE TABLE "StoreVisitDay" (
    "storeId" TEXT NOT NULL,
    "day" DATE NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "StoreVisitDay_pkey" PRIMARY KEY ("storeId","day")
);

CREATE TABLE "StoreVisitTag" (
    "tag" TEXT NOT NULL,
    "day" DATE NOT NULL,
    CONSTRAINT "StoreVisitTag_pkey" PRIMARY KEY ("tag")
);

CREATE TABLE "VisitSecret" (
    "day" DATE NOT NULL,
    "secret" BYTEA NOT NULL,
    CONSTRAINT "VisitSecret_pkey" PRIMARY KEY ("day")
);

CREATE INDEX "StoreVisitTag_day_idx" ON "StoreVisitTag"("day");

ALTER TABLE "StoreVisitDay" ADD CONSTRAINT "StoreVisitDay_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
