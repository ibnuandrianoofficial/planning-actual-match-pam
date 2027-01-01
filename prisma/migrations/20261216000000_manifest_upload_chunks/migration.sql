CREATE TABLE "ManifestUpload" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "shipmentId" TEXT NOT NULL REFERENCES "Shipment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "imported" INTEGER
);

CREATE INDEX "ManifestUpload_userId_createdAt_idx" ON "ManifestUpload"("userId", "createdAt");

CREATE TABLE "ManifestChunk" (
  "uploadId" TEXT NOT NULL REFERENCES "ManifestUpload"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "position" INTEGER NOT NULL,
  "rows" JSONB NOT NULL,
  PRIMARY KEY ("uploadId", "position")
);
