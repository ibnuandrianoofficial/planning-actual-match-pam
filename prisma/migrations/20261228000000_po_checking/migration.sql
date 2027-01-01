ALTER TABLE "User" ADD COLUMN "nik" TEXT NOT NULL DEFAULT '';
CREATE INDEX "ManifestItem_shipmentId_poNo_no_idx" ON "ManifestItem"("shipmentId", "poNo", "no");
