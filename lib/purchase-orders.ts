import { compareManifestPO } from "./manifest";
import { PO_WORKSPACE_ID } from "./po-workspace";
import { prisma } from "./prisma";

export type OrderSummary = {
  id: number;
  shipmentId: string;
  poNo: string;
  sourceFileName: string | null;
  source: string;
  status: string;
  archivedAt: Date | null;
  activeUntil: Date | null;
  createdAt: Date;
  total: number;
  scanned: number;
  quantity: number;
  hasTimestamp: boolean;
};

export const poLabel = (number: string) => number
  ? (/^PO(?:\s|[-_])/i.test(number) ? number : `PO ${number}`)
  : "Tanpa nomor PO";
export const purchaseOrderLabel = (order: Pick<OrderSummary, "poNo" | "sourceFileName">) =>
  order.sourceFileName ?? poLabel(order.poNo);

export const poSequence = (id: number) => String(id).padStart(4, "0");
export function poIsArchived(order: { archivedAt: Date | null; activeUntil: Date | null }, now = Date.now()) {
  return order.archivedAt !== null || (order.activeUntil !== null && order.activeUntil.getTime() <= now);
}

export const scanEnabled = (po: OrderSummary) => !poIsArchived(po) && ["OPEN", "LOADING"].includes(po.status);

export function scannableOrders(orders: OrderSummary[]) {
  return orders.filter((po) => scanEnabled(po) && po.total > 0).sort((a, b) =>
    compareManifestPO(a.poNo, b.poNo)
    || compareManifestPO(a.sourceFileName ?? "", b.sourceFileName ?? "")
    || Number(b.shipmentId === PO_WORKSPACE_ID) - Number(a.shipmentId === PO_WORKSPACE_ID)
    || a.source.localeCompare(b.source, "id"));
}

export async function listPurchaseOrders() {
  return prisma.$queryRaw<OrderSummary[]>`
    SELECT po.id, po."shipmentId", po."poNo", po."archivedAt", po."activeUntil", po."createdAt", po."sourceFileName",
      shipment."containerNumber" AS source, shipment.status::text AS status,
      COUNT(item.id)::int AS total, COUNT(scan.id)::int AS scanned,
      COALESCE(SUM(item.qty), 0)::float8 AS quantity,
      BOOL_OR(item."sourceTimestamp" IS NOT NULL) AS "hasTimestamp"
    FROM "PurchaseOrder" AS po
    JOIN "Shipment" AS shipment ON shipment.id = po."shipmentId"
    LEFT JOIN "ManifestItem" AS item ON item."shipmentId" = po."shipmentId" AND item."poNo" = po."poNo"
    LEFT JOIN "Scan" AS scan ON scan."shipmentId" = po."shipmentId" AND scan.barcode = item."qrCode"
    GROUP BY po.id, shipment.id
    ORDER BY po.id DESC
  `;
}

export function scanPoHref(po: OrderSummary) {
  return `/scan?${new URLSearchParams({ shipment: po.shipmentId, po: po.poNo })}`;
}
