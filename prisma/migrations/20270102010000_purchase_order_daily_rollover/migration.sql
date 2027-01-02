ALTER TABLE "PurchaseOrder" ADD COLUMN "activeUntil" TIMESTAMP(3);

UPDATE "PurchaseOrder" AS po
SET "activeUntil" = ((date_trunc('day', CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta') + INTERVAL '1 day')
  AT TIME ZONE 'Asia/Jakarta') AT TIME ZONE 'UTC'
FROM "Shipment" AS shipment
WHERE shipment.id = po."shipmentId" AND shipment.status IN ('OPEN', 'LOADING')
  AND po."archivedAt" IS NULL
  AND ((po."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Jakarta')::date
    = (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date;
