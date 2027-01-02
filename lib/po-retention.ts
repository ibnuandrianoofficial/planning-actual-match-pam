import { Prisma } from "@prisma/client";
import { prisma } from "./prisma";

export async function purgePurchaseOrder(
  tx: Prisma.TransactionClient,
  order: { id: number; shipmentId: string; poNo: string },
  containerNumber: string,
) {
  const { id, shipmentId, poNo } = order;
  await tx.$executeRaw`
    DELETE FROM "ActivityLog" AS log USING "ManifestItem" AS item
    WHERE item."shipmentId" = ${shipmentId} AND item."poNo" = ${poNo}
      AND log."shipmentId" = item."shipmentId" AND log.action IN ('DOUBLE_SCAN', 'NOT_IN_MANIFEST')
      AND log.detail = item."qrCode" || ' @ ' || ${containerNumber}
  `;
  await tx.$executeRaw`
    DELETE FROM "Scan" AS scan USING "ManifestItem" AS item
    WHERE item."shipmentId" = ${shipmentId} AND item."poNo" = ${poNo}
      AND scan."shipmentId" = item."shipmentId" AND scan.barcode = item."qrCode"
  `;
  await tx.pOEvent.deleteMany({ where: { purchaseOrderId: id } });
  await tx.manifestItem.deleteMany({ where: { shipmentId, poNo } });
  await tx.purchaseOrder.delete({ where: { id } });
  await tx.shipment.update({ where: { id: shipmentId }, data: { manifestRevision: { increment: 1 } } });
}

const batchSize = 100;
export async function purgeExpiredPurchaseOrders() {
  const expired = Prisma.sql`
    FROM "PurchaseOrder" po JOIN "Shipment" shipment ON shipment.id = po."shipmentId"
    WHERE (po."archivedAt" IS NOT NULL OR po."activeUntil" <= (clock_timestamp() AT TIME ZONE 'UTC')
      OR shipment.status NOT IN ('OPEN', 'LOADING'))
      AND (((po."createdAt" AT TIME ZONE 'UTC') AT TIME ZONE 'Asia/Jakarta')::date + INTERVAL '1 month')::date
        <= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')::date
  `;
  const orders = await prisma.$queryRaw<{ id: number; shipmentId: string; poNo: string }[]>`
    SELECT po.id, po."shipmentId", po."poNo" ${expired} ORDER BY po.id LIMIT ${batchSize}
  `;
  for (const order of orders) {
    await prisma.$transaction(async (tx) => {
      const [shipment] = await tx.$queryRaw<{ containerNumber: string }[]>`
        SELECT "containerNumber" FROM "Shipment" WHERE id = ${order.shipmentId} FOR UPDATE
      `;
      if (!shipment) return;
      const [stillExpired] = await tx.$queryRaw<{ id: number }[]>`
        SELECT po.id ${expired} AND po.id = ${order.id} AND po."shipmentId" = ${order.shipmentId}
      `;
      if (stillExpired) await purgePurchaseOrder(tx, order, shipment.containerNumber);
    }, { maxWait: 10000, timeout: 30000 });
  }
  return orders.length === batchSize;
}
