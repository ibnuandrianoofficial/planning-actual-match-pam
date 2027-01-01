ALTER TABLE "User" ADD COLUMN "employeeNumber" TEXT NOT NULL DEFAULT '';

CREATE TYPE "POEventKind" AS ENUM ('LEGACY', 'IMPORT', 'SCAN', 'DOUBLE_SCAN', 'REJECTED_SCAN', 'ARCHIVE');

CREATE TABLE "PurchaseOrder" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "shipmentId" TEXT NOT NULL REFERENCES "Shipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "poNo" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archivedAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "PurchaseOrder_shipmentId_poNo_key" ON "PurchaseOrder"("shipmentId", "poNo");

CREATE TABLE "POEvent" (
    "id" SERIAL NOT NULL PRIMARY KEY,
    "purchaseOrderId" INTEGER NOT NULL REFERENCES "PurchaseOrder"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    "userId" TEXT REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    "kind" "POEventKind" NOT NULL,
    "barcode" TEXT,
    "detail" TEXT,
    "itemCount" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "POEvent_purchaseOrderId_createdAt_id_idx" ON "POEvent"("purchaseOrderId", "createdAt", "id");

-- Legacy manifests have a shipment date and scan timestamps, but no PO import date.
INSERT INTO "PurchaseOrder" ("shipmentId", "poNo", "createdAt")
SELECT s.id, i."poNo", GREATEST(s."createdAt", COALESCE(MIN(scan."scannedAt"), s."createdAt"))
FROM "ManifestItem" i
JOIN "Shipment" s ON s.id = i."shipmentId"
LEFT JOIN "Scan" scan ON scan."shipmentId" = i."shipmentId" AND scan.barcode = i."qrCode"
GROUP BY s.id, i."poNo"
ORDER BY s."createdAt", s.id, i."poNo";

INSERT INTO "POEvent" ("purchaseOrderId", "kind", "itemCount")
SELECT po.id, 'LEGACY', COUNT(*)::int
FROM "PurchaseOrder" po
JOIN "ManifestItem" i ON i."shipmentId" = po."shipmentId" AND i."poNo" = po."poNo"
GROUP BY po.id;

INSERT INTO "POEvent" ("purchaseOrderId", "userId", "kind", "barcode", "createdAt")
SELECT po.id, scan."userId", 'SCAN', scan.barcode, scan."scannedAt"
FROM "Scan" scan
JOIN "ManifestItem" i ON i."shipmentId" = scan."shipmentId" AND i."qrCode" = scan.barcode
JOIN "PurchaseOrder" po ON po."shipmentId" = i."shipmentId" AND po."poNo" = i."poNo";

-- Recover duplicates only where a historical log maps exactly to a manifest barcode.
INSERT INTO "POEvent" ("purchaseOrderId", "userId", "kind", "barcode", "createdAt")
SELECT po.id, log."userId", 'DOUBLE_SCAN', i."qrCode", log."createdAt"
FROM "ActivityLog" log
JOIN "Shipment" s ON s.id = log."shipmentId"
JOIN "ManifestItem" i ON i."shipmentId" = s.id
  AND i."qrCode" = left(log.detail, length(log.detail) - length(s."containerNumber") - 3)
  AND log.detail = i."qrCode" || ' @ ' || s."containerNumber"
JOIN "PurchaseOrder" po ON po."shipmentId" = i."shipmentId" AND po."poNo" = i."poNo"
WHERE log.action = 'DOUBLE_SCAN';
