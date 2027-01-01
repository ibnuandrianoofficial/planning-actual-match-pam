import ExcelJS from "exceljs";
import * as XLSX from "xlsx";
import { auth } from "@/lib/auth";
import { compareManifestPO, manifestSourceColumns, manifestStatusColumns, manifestValues, protectManifestCsv } from "@/lib/manifest";
import { prisma } from "@/lib/prisma";
import { rateLimit } from "@/lib/ratelimit";
import { getScanStatus } from "@/lib/scan-status";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user) return new Response("Unauthorized", { status: 401 });

  const paramsQuery = new URL(request.url).searchParams;
  const format = paramsQuery.get("format");
  const po = paramsQuery.get("po");
  if (format !== "xlsx" && format !== "csv") return new Response("Format tidak didukung", { status: 400 });
  if (!rateLimit(`manifest-export:${session.user.id}`, 10, 60_000)) {
    return new Response("Terlalu banyak permintaan", { status: 429 });
  }

  const { id } = await params;
  const shipment = await prisma.shipment.findUnique({
    where: { id },
    select: {
      containerNumber: true,
      manifest: { where: po === null ? undefined : { poNo: po }, orderBy: [{ no: "asc" }, { qrCode: "asc" }] },
      scans: { select: { barcode: true, dupCount: true } },
      purchaseOrders: { where: { archivedAt: { not: null } }, select: { poNo: true } },
    },
  });
  if (!shipment) return new Response("Pengiriman tidak ditemukan", { status: 404 });
  if (po !== null && !shipment.manifest.length) return new Response("PO tidak ditemukan", { status: 404 });
  const archived = new Set(shipment.purchaseOrders.map((order) => order.poNo));
  if (po !== null && archived.has(po)) return new Response("PO telah diarsipkan", { status: 404 });

  const scans = new Map(shipment.scans.map(({ barcode, dupCount }) => [barcode, dupCount]));
  const items = shipment.manifest.filter((item) => !archived.has(item.poNo))
    .sort((a, b) => compareManifestPO(a.poNo, b.poNo) || a.no - b.no);
  const hasTimestamp = items.some((item) => item.sourceTimestamp !== null);
  const headings = [...manifestSourceColumns(hasTimestamp), ...manifestStatusColumns];
  const rows = items.map((item) => {
    const repeats = scans.get(item.qrCode);
    const status = getScanStatus(repeats);
    return {
      values: [...manifestValues(item, hasTimestamp), status.label, repeats ?? 0],
      fill: status.fill,
    };
  });
  const container = (po === null ? shipment.containerNumber : `PO-${po || "tanpa-nomor"}`).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 100);
  const responseHeaders = {
    "Cache-Control": "private, no-store",
    "Content-Disposition": `attachment; filename="daftar-barang-${container}.${format}"`,
  };

  if (format === "csv") {
    const sheet = XLSX.utils.aoa_to_sheet([headings, ...rows.map(({ values }) => values.map(protectManifestCsv))]);
    return new Response("\uFEFF" + XLSX.utils.sheet_to_csv(sheet), {
      headers: { ...responseHeaders, "Content-Type": "text/csv; charset=utf-8" },
    });
  }

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet("Daftar barang", { views: [{ state: "frozen", ySplit: 1 }] });
  const widths = [8, 32, 23, 12, 20, 12, 8, ...(hasTimestamp ? [28] : []), 22, 15];
  sheet.columns = headings.map((header, index) => ({ header, width: widths[index] }));
  sheet.getRow(1).font = { bold: true };
  for (const { values, fill } of rows) {
    const barcode = sheet.addRow(values).getCell(2);
    if (fill) barcode.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
  }
  return new Response(new Uint8Array(await workbook.xlsx.writeBuffer()), {
    headers: {
      ...responseHeaders,
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    },
  });
}
