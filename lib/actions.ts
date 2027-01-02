"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@prisma/client";
import { manifestFileName, manifestUploadRowSchema } from "./manifest";
import { auth } from "./auth";
import { prisma } from "./prisma";
import { rateLimit } from "./ratelimit";
import { fileWorkspaceId, isFileWorkspace, PO_WORKSPACE_ID } from "./po-workspace";
import { purgePurchaseOrder } from "./po-retention";
import { poIsArchived } from "./purchase-orders";
import { nextMidnightWIB } from "./utils";
import { scanSchema } from "./validators";
import type { ScanResult } from "@/types";
const shipmentTransaction = { maxWait: 10000, timeout: 30000 };

type Role = "ADMIN" | "SUPERVISOR" | "SCANNER";
async function guard(roles?: Role[]) {
  const s = await auth();
  if (!s?.user) throw new Error("Unauthorized");
  if (roles && !roles.includes(s.user.role)) throw new Error("Forbidden");
  return s.user;
}
export async function scanBarcode(shipmentId: string, barcode: string, expectedBarcode?: string, poNo?: string): Promise<ScanResult> {
  const u = await guard();
  if (!rateLimit(`scan:${u.id}`, 120, 60_000)) return { ok: false, kind: "error", message: "Terlalu banyak scan. Tunggu sebentar." };
  const p = scanSchema.safeParse({ shipmentId, barcode, expectedBarcode, poNo });
  if (!p.success) return { ok: false, kind: "error", message: "Barcode atau shipment tidak valid" };
  const code = p.data.barcode;
  return prisma.$transaction(async (tx): Promise<ScanResult> => {
    const sh = await lockShipment(tx, p.data.shipmentId);
    if (!sh || !["OPEN", "LOADING"].includes(sh.status))
      return { ok: false, kind: "error", message: "Pengiriman tidak aktif" };
    const listed = await tx.manifestItem.findUnique({
      where: { shipmentId_qrCode: { shipmentId: sh.id, qrCode: code } }, select: { poNo: true },
    });
    const targetPo = p.data.poNo ?? listed?.poNo;
    const order = targetPo === undefined ? null : await tx.purchaseOrder.findUnique({
      where: { shipmentId_poNo: { shipmentId: sh.id, poNo: targetPo } },
      select: { id: true, archivedAt: true, activeUntil: true },
    });
    if (targetPo !== undefined && (!order || poIsArchived(order))) {
      return { ok: false, kind: "error", message: "PO tidak aktif. Pilih PO yang tersedia." };
    }
    const event = { userId: u.id, barcode: code };
    if (p.data.expectedBarcode && p.data.expectedBarcode !== code) {
      if (order) await tx.pOEvent.create({ data: { ...event, purchaseOrderId: order.id, kind: "REJECTED_SCAN", detail: `Barcode yang diharapkan: ${p.data.expectedBarcode}` } });
      return { ok: false, kind: "error", message: `Barcode berbeda. Diharapkan: ${p.data.expectedBarcode}. Terbaca: ${code}.` };
    }
    if (!listed && !(await tx.manifestItem.findFirst({ where: { shipmentId: sh.id }, select: { id: true } }))) {
      return { ok: false, kind: "error", message: "Impor daftar barang Excel atau CSV sebelum scan." };
    }
    const where = { shipmentId_barcode: { shipmentId: sh.id, barcode: code } };
    const audit = { userId: u.id, shipmentId: sh.id, detail: `${code} @ ${sh.containerNumber}` };
    if (!listed || (p.data.poNo !== undefined && listed.poNo !== p.data.poNo)) {
      await tx.activityLog.create({ data: { ...audit, action: "NOT_IN_MANIFEST" } });
      if (order) await tx.pOEvent.create({ data: { ...event, purchaseOrderId: order.id, kind: "REJECTED_SCAN", detail: "Barcode tidak terdaftar di PO ini." } });
      return { ok: false, kind: "unlisted", barcode: code, containerNumber: p.data.poNo ?? sh.containerNumber };
    }
    if (!order) return { ok: false, kind: "error", message: "PO tidak ditemukan." };
    const first = await tx.scan.findUnique({ where, include: { user: { select: { name: true } } } });
    if (first) {
      await tx.scan.update({ where, data: { dupCount: { increment: 1 } } });
      await tx.activityLog.create({ data: { ...audit, action: "DOUBLE_SCAN" } });
      await tx.pOEvent.create({ data: { ...event, purchaseOrderId: order.id, kind: "DOUBLE_SCAN" } });
      return { ok: false, kind: "double", barcode: code, by: first.user.name, at: first.scannedAt.toISOString() };
    }
    await tx.scan.create({ data: { barcode: code, shipmentId: sh.id, userId: u.id } });
    await tx.pOEvent.create({ data: { ...event, purchaseOrderId: order.id, kind: "SCAN" } });
    const count = await tx.scan.count({ where: { shipmentId: sh.id } });
    return { ok: true, barcode: code, count };
  }, shipmentTransaction);
}

// Scan dan impor mengunci baris pengiriman yang sama sebelum membaca daftar.
async function lockShipment(tx: Prisma.TransactionClient, id: string) {
  const [shipment] = await tx.$queryRaw<{ id: string; status: string; containerNumber: string; manifestRevision: number }[]>
    `SELECT "id", "status", "containerNumber", "manifestRevision" FROM "Shipment" WHERE "id" = ${id} FOR UPDATE`;
  return shipment;
}

export async function beginPOUpload(filename?: string) {
  const u = await guard();
  const name = manifestFileName.optional().safeParse(filename);
  if (!name.success) throw new Error("Nama file Excel atau CSV tidak valid.");
  const shipmentId = name.data === undefined ? PO_WORKSPACE_ID : fileWorkspaceId(name.data);
  const shipment = await ensurePOWorkspace(shipmentId);
  return stageManifestUpload(u.id, shipmentId, shipment.manifestRevision);
}

function ensurePOWorkspace(id = PO_WORKSPACE_ID) {
  return prisma.shipment.upsert({
    where: { id },
    update: { id },
    create: {
      id,
      containerNumber: id === PO_WORKSPACE_ID ? "DAFTAR-PO-PEMERIKSAAN-GUDANG" : id,
      customerName: "PT Adis Dimension Footwear",
      destinationCountry: "",
      destinationPort: "",
      shipmentDate: new Date(),
    },
    select: { manifestRevision: true },
  });
}

async function stageManifestUpload(userId: string, shipmentId: string, baseRevision: number) {
  await prisma.manifestUpload.deleteMany({
    where: { userId, createdAt: { lt: new Date(Date.now() - 24 * 60 * 60 * 1000) } },
  });
  return (await prisma.manifestUpload.create({ data: { shipmentId, userId, baseRevision }, select: { id: true } })).id;
}

async function lockManifestUpload(tx: Prisma.TransactionClient, id: string, userId: string) {
  const [upload] = await tx.$queryRaw<{ shipmentId: string; imported: number | null }[]>
    `SELECT "shipmentId", "imported" FROM "ManifestUpload" WHERE "id" = ${id} AND "userId" = ${userId} FOR UPDATE`;
  return upload;
}

export async function saveManifestChunk(uploadId: string, position: number, rows: unknown) {
  const u = await guard();
  const parsed = manifestUploadRowSchema.array().min(1).max(500).safeParse(rows);
  if (!parsed.success || !Number.isInteger(position) || position < 0 || position > 2147483647) return false;
  return prisma.$transaction(async (tx) => {
    const upload = await lockManifestUpload(tx, uploadId, u.id);
    if (!upload || upload.imported !== null) return false;
    if (isFileWorkspace(upload.shipmentId) && parsed.data.some((row) =>
      !row.sourceFileName || fileWorkspaceId(row.sourceFileName) !== upload.shipmentId)) return false;
    await tx.manifestChunk.upsert({
      where: { uploadId_position: { uploadId, position } },
      create: { uploadId, position, rows: parsed.data }, update: {},
    });
    return true;
  });
}

export async function finishManifestUpload(uploadId: string, batches: number) {
  const u = await guard();
  if (!Number.isSafeInteger(batches) || batches < 1) return null;
  const result = await prisma.$transaction(async (tx) => {
    const upload = await lockManifestUpload(tx, uploadId, u.id);
    if (!upload) return null;
    if (upload.imported !== null) return { id: upload.shipmentId, count: upload.imported };
    const shipment = await lockShipment(tx, upload.shipmentId);
    if (!shipment || !["OPEN", "LOADING"].includes(shipment.status)) return null;
    const chunks = await tx.manifestChunk.aggregate({
      where: { uploadId }, _count: { _all: true }, _max: { position: true },
    });
    if (chunks._count._all !== batches || chunks._max.position !== batches - 1) return null;
    const incoming = Prisma.sql`
      SELECT item.*, chunk.position AS chunk_position, staged.row_position
      FROM "ManifestChunk" AS chunk
      CROSS JOIN LATERAL jsonb_array_elements(chunk."rows") WITH ORDINALITY AS staged(value, row_position)
      CROSS JOIN LATERAL jsonb_to_record(staged.value) AS item("no" INT, "qrCode" TEXT, "poNo" TEXT, "poItem" TEXT, "styleCode" TEXT, "size" TEXT, "qty" INT, "sourceTimestamp" TEXT, "sourceFileName" TEXT)
      WHERE chunk."uploadId" = ${uploadId}
    `;
    const [archived] = await tx.$queryRaw<{ poNo: string }[]>`
      SELECT po."poNo" FROM "PurchaseOrder" po
      JOIN (${incoming}) AS item ON item."poNo" = po."poNo"
      WHERE po."shipmentId" = ${shipment.id}
        AND (po."archivedAt" IS NOT NULL OR po."activeUntil" <= (clock_timestamp() AT TIME ZONE 'UTC'))
        AND EXISTS (
          SELECT 1 FROM "ManifestItem" old WHERE old."shipmentId" = po."shipmentId" AND old."poNo" = po."poNo"
        )
      LIMIT 1
    `;
    if (archived) return { reason: "archived-po", poNo: archived.poNo } as const;
    const [conflict] = await tx.$queryRaw<{ barcode: string }[]>`
      WITH incoming AS MATERIALIZED (${incoming})
      SELECT item."qrCode" AS barcode
      FROM incoming AS item
      LEFT JOIN "ManifestItem" AS old ON old."shipmentId" = ${shipment.id} AND old."qrCode" = item."qrCode"
      GROUP BY item."qrCode"
      HAVING bool_or(item."poNo" = '' OR (old.id IS NOT NULL AND
        (old."poNo", old."poItem", old."styleCode", old.size, old.qty) IS DISTINCT FROM
        (item."poNo", item."poItem", item."styleCode", item.size, item.qty)))
        OR count(DISTINCT (item."poNo", item."poItem", item."styleCode", item.size, item.qty)) > 1
        OR count(DISTINCT NULLIF(item."sourceTimestamp", '')) > 1
        OR bool_or(NULLIF(old."sourceTimestamp", '') <> NULLIF(item."sourceTimestamp", ''))
      LIMIT 1
    `;
    if (conflict) return { reason: "po-conflict", barcode: conflict.barcode } as const;
    const imports = await tx.$queryRaw<{ poNo: string; count: number }[]>`
      SELECT item."poNo", COUNT(DISTINCT item."qrCode")::int AS count
      FROM (${incoming}) AS item
      LEFT JOIN "ManifestItem" AS old ON old."shipmentId" = ${shipment.id} AND old."qrCode" = item."qrCode"
      WHERE old.id IS NULL
      GROUP BY item."poNo" ORDER BY MIN(item."no"), item."poNo"
    `;
    const count = await tx.$executeRaw`
      INSERT INTO "ManifestItem" ("id", "shipmentId", "no", "qrCode", "poNo", "poItem", "styleCode", "size", "qty", "sourceTimestamp")
      SELECT gen_random_uuid()::text, ${shipment.id}, item."no", item."qrCode", item."poNo", item."poItem", item."styleCode", item."size", item."qty", item."sourceTimestamp"
      FROM (${incoming}) AS item
      ORDER BY item."qrCode", NULLIF(item."sourceTimestamp", '') IS NULL, item."sourceTimestamp" IS NULL, item."no"
      ON CONFLICT ("shipmentId", "qrCode") DO NOTHING
    `;
    const updated = await tx.$executeRaw`
      UPDATE "ManifestItem" AS old SET "sourceTimestamp" = incoming.timestamp
      FROM (
        SELECT "qrCode", COALESCE(MAX(NULLIF("sourceTimestamp", '')), MAX("sourceTimestamp")) AS timestamp
        FROM (${incoming}) AS item GROUP BY "qrCode"
      ) AS incoming
      WHERE old."shipmentId" = ${shipment.id} AND old."qrCode" = incoming."qrCode"
        AND (old."sourceTimestamp" IS NULL OR old."sourceTimestamp" = '')
        AND incoming.timestamp IS NOT NULL AND old."sourceTimestamp" IS DISTINCT FROM incoming.timestamp
    `;
    if (imports.length) {
      const where = { shipmentId: shipment.id, poNo: { in: imports.map((row) => row.poNo) } };
      const existing = await tx.purchaseOrder.findMany({ where, select: { poNo: true } });
      const registered = new Set(existing.map((row) => row.poNo));
      const newOrders = imports.filter((row) => !registered.has(row.poNo));
      const activeUntil = nextMidnightWIB();
      if (newOrders.length) await tx.purchaseOrder.createMany({
        data: newOrders.map((row) => ({ shipmentId: shipment.id, poNo: row.poNo, activeUntil })),
      });
      await tx.purchaseOrder.updateMany({ where: { ...where, archivedAt: { not: null } }, data: { archivedAt: null, activeUntil } });
      const orders = await tx.purchaseOrder.findMany({ where, select: { id: true, poNo: true } });
      const counts = new Map(imports.map((row) => [row.poNo, row.count]));
      await tx.pOEvent.createMany({ data: orders.map((order) => ({
        purchaseOrderId: order.id, userId: u.id, kind: "IMPORT", itemCount: counts.get(order.poNo),
      })) });
    }
    await tx.$executeRaw`
      UPDATE "PurchaseOrder" AS po SET "sourceFileName" = named."sourceFileName"
      FROM (
        SELECT DISTINCT ON (item."poNo") item."poNo", item."sourceFileName"
        FROM (${incoming}) AS item
        WHERE item."sourceFileName" IS NOT NULL
        ORDER BY item."poNo", item.chunk_position DESC, item.row_position DESC
      ) AS named
      WHERE po."shipmentId" = ${shipment.id} AND po."poNo" = named."poNo"
        AND po."sourceFileName" IS DISTINCT FROM named."sourceFileName"
    `;
    await tx.activityLog.create({ data: {
      shipmentId: shipment.id, userId: u.id, action: "MANIFEST_IMPORT",
      detail: `${count} baris @ ${shipment.containerNumber}`,
    } });
    await tx.manifestChunk.deleteMany({ where: { uploadId } });
    await tx.manifestUpload.update({ where: { id: uploadId }, data: { imported: count } });
    await tx.shipment.update({ where: { id: shipment.id }, data: { manifestRevision: { increment: 1 } } });
    return { id: shipment.id, count, updated };
  }, shipmentTransaction);
  if (!result) return null;
  if ("reason" in result) return {
    ok: false, reason: result.reason,
    barcode: "barcode" in result ? result.barcode : undefined,
    poNo: "poNo" in result ? result.poNo : undefined,
  } as const;
  revalidatePath("/scan");
  revalidatePath("/dashboard");
  return { ok: true, shipmentId: result.id, count: result.count, updated: result.updated ?? 0 } as const;
}

export async function deletePurchaseOrder(fd: FormData) {
  await guard(["ADMIN"]);
  const id = Number(fd.get("id"));
  if (!Number.isInteger(id) || id < 1 || id > 2147483647) return;
  const order = await prisma.purchaseOrder.findUnique({ where: { id }, select: { shipmentId: true, poNo: true } });
  if (!order) return;
  await prisma.$transaction(async (tx) => {
    const shipment = await lockShipment(tx, order.shipmentId);
    if (!shipment) return;
    const where = { id, ...order };
    if (!await tx.purchaseOrder.findFirst({ where, select: { id: true } })) return;
    await purgePurchaseOrder(tx, where, shipment.containerNumber);
  }, shipmentTransaction);
  revalidatePath("/dashboard");
  revalidatePath("/scan");
  redirect(fd.get("from") === "previous" ? "/dashboard?previous=1&result=deleted" : "/scan?removed=1");
}

export async function restorePurchaseOrder(fd: FormData) {
  const user = await guard();
  const id = Number(fd.get("id"));
  if (!Number.isSafeInteger(id) || id < 1 || id > 2147483647) return;
  const original = await prisma.purchaseOrder.findUnique({ where: { id }, select: { shipmentId: true } });
  if (!original) redirect("/dashboard?previous=1&result=missing");
  const targetId = isFileWorkspace(original.shipmentId) ? original.shipmentId : PO_WORKSPACE_ID;
  if (original.shipmentId !== targetId) await ensurePOWorkspace();
  const result = await prisma.$transaction(async (tx) => {
    const ids = [...new Set([original.shipmentId, targetId])].sort();
    const shipments = await tx.$queryRaw<{ id: string; status: string; containerNumber: string }[]>`
      SELECT id, status, "containerNumber" FROM "Shipment" WHERE id IN (${Prisma.join(ids)}) ORDER BY id FOR UPDATE
    `;
    const source = shipments.find((shipment) => shipment.id === original.shipmentId);
    const target = shipments.find((shipment) => shipment.id === targetId);
    const order = await tx.purchaseOrder.findUnique({ where: { id } });
    if (!source || !order || order.shipmentId !== source.id) return "missing";
    if (!target || !["OPEN", "LOADING"].includes(target.status)) return "workspace";
    if (!poIsArchived(order) && ["OPEN", "LOADING"].includes(source.status)) return "active";
    if (source.id !== target.id) {
      const previous = { shipmentId: source.id, poNo: order.poNo };
      if (await tx.purchaseOrder.findUnique({ where: { shipmentId_poNo: { shipmentId: target.id, poNo: order.poNo } } })) return "conflict";
      const [collision] = await tx.$queryRaw<{ found: boolean }[]>`
        SELECT EXISTS (
          SELECT 1 FROM "ManifestItem" old
          WHERE old."shipmentId" = ${source.id} AND old."poNo" = ${order.poNo}
            AND (EXISTS (SELECT 1 FROM "ManifestItem" item WHERE item."shipmentId" = ${target.id} AND item."qrCode" = old."qrCode")
              OR EXISTS (SELECT 1 FROM "Scan" scan WHERE scan."shipmentId" = ${target.id} AND scan.barcode = old."qrCode"))
        ) AS found
      `;
      if (collision.found) return "conflict";
      await tx.$executeRaw`
        UPDATE "Scan" AS scan SET "shipmentId" = ${target.id}
        FROM "ManifestItem" AS item
        WHERE scan."shipmentId" = ${source.id} AND item."shipmentId" = scan."shipmentId"
          AND item."poNo" = ${order.poNo} AND item."qrCode" = scan.barcode
      `;
      await tx.$executeRaw`
        UPDATE "ActivityLog" AS log SET "shipmentId" = ${target.id}, detail = item."qrCode" || ' @ ' || ${target.containerNumber}
        FROM "ManifestItem" AS item
        WHERE log."shipmentId" = ${source.id} AND item."shipmentId" = log."shipmentId"
          AND item."poNo" = ${order.poNo} AND log.action IN ('DOUBLE_SCAN', 'NOT_IN_MANIFEST')
          AND log.detail = item."qrCode" || ' @ ' || ${source.containerNumber}
      `;
      await tx.manifestItem.updateMany({ where: previous, data: { shipmentId: target.id } });
    }
    await tx.purchaseOrder.update({ where: { id }, data: { archivedAt: null, activeUntil: nextMidnightWIB(), shipmentId: target.id } });
    await tx.shipment.updateMany({ where: { id: { in: ids } }, data: { manifestRevision: { increment: 1 } } });
    await tx.activityLog.create({ data: {
      userId: user.id, shipmentId: target.id, action: "PO_RESTORE", detail: String(id),
    } });
    return "restored";
  }, shipmentTransaction);
  revalidatePath("/dashboard");
  revalidatePath("/scan");
  redirect(`/dashboard?previous=1&po=${id}&result=${result}#data-po`);
}
