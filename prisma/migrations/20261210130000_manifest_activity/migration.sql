ALTER TABLE "ActivityLog" ADD COLUMN "shipmentId" TEXT;
ALTER TABLE "ActivityLog" ADD CONSTRAINT "ActivityLog_shipmentId_fkey"
  FOREIGN KEY ("shipmentId") REFERENCES "Shipment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "ActivityLog_shipmentId_action_idx" ON "ActivityLog"("shipmentId", "action");
