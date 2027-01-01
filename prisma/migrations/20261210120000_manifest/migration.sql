-- AlterTable
ALTER TABLE "Scan" ADD COLUMN "dupCount" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "ManifestItem" (
    "id" TEXT NOT NULL,
    "shipmentId" TEXT NOT NULL,
    "no" INTEGER NOT NULL,
    "qrCode" TEXT NOT NULL,
    "poNo" TEXT NOT NULL,
    "poItem" TEXT NOT NULL,
    "styleCode" TEXT NOT NULL,
    "size" TEXT NOT NULL,
    "qty" INTEGER NOT NULL,

    CONSTRAINT "ManifestItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ManifestItem_shipmentId_no_idx" ON "ManifestItem"("shipmentId", "no");

-- CreateIndex
CREATE UNIQUE INDEX "ManifestItem_shipmentId_qrCode_key" ON "ManifestItem"("shipmentId", "qrCode");

-- AddForeignKey
ALTER TABLE "ManifestItem" ADD CONSTRAINT "ManifestItem_shipmentId_fkey" FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
