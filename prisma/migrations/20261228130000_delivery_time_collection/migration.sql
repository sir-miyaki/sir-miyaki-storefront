-- Settings > Delivery (OS-delivery, 18 Dec): delivery time and collection.
ALTER TABLE "Store" ADD COLUMN "deliveryTime" TEXT NOT NULL DEFAULT '',
ADD COLUMN "collectionOn" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "collectionWhere" TEXT NOT NULL DEFAULT '',
ADD COLUMN "collectionWhen" TEXT NOT NULL DEFAULT '';
