import Link from "next/link";
import { Download, ScanBarcode } from "lucide-react";
import AutoRefresh from "@/components/AutoRefresh";
import DeletePO from "@/components/DeletePO";
import POHistory from "@/components/POHistory";
import POPicker from "@/components/POPicker";
import { Card } from "@/components/ui";
import { manifestSourceColumns } from "@/lib/manifest";
import { prisma } from "@/lib/prisma";
import { listPurchaseOrders, poLabel, poSequence, purchaseOrderLabel, scannableOrders, type OrderSummary } from "@/lib/purchase-orders";
import { getScanStatus } from "@/lib/scan-status";
import { requireUser } from "@/lib/session";
import POUpload from "./POUpload";
import { ScanControls } from "./Scanner";

const pageSize = 50;
export default async function ScanPage({ searchParams }: { searchParams: Promise<{ shipment?: string; po?: string; page?: string; item?: string; historyPage?: string; removed?: string }> }) {
  const user = await requireUser();
  const query = await searchParams;
  const orders = scannableOrders(await listPurchaseOrders());
  const selected = query.shipment
    ? orders.find((po) => po.shipmentId === query.shipment && (query.po === undefined || po.poNo === query.po))
    : orders[0];
  const pageCount = Math.max(1, Math.ceil((selected?.total ?? 0) / pageSize));
  const requestedPage = Number(query.page);
  const page = Number.isSafeInteger(requestedPage) ? Math.max(1, Math.min(requestedPage, pageCount)) : 1;
  const where = selected ? { shipmentId: selected.shipmentId, poNo: selected.poNo } : undefined;
  const [rows, item] = where ? await Promise.all([
    prisma.manifestItem.findMany({ where, orderBy: [{ no: "asc" }, { qrCode: "asc" }], skip: (page - 1) * pageSize, take: pageSize }),
    query.item ? prisma.manifestItem.findFirst({ where: { ...where, id: query.item }, select: { id: true, qrCode: true } }) : null,
  ]) : [[], null];
  const scans = selected && rows.length ? await prisma.scan.findMany({
    where: { shipmentId: selected.shipmentId, barcode: { in: rows.map((row) => row.qrCode) } },
    select: { barcode: true, dupCount: true },
  }) : [];
  const repeats = new Map(scans.map((scan) => [scan.barcode, scan.dupCount]));

  function href(po: OrderSummary, pageNumber = 1, itemId?: string, historyPage?: number) {
    const params = new URLSearchParams({ shipment: po.shipmentId, po: po.poNo });
    if (pageNumber > 1) params.set("page", String(pageNumber));
    if (itemId) params.set("item", itemId);
    if (historyPage) params.set("historyPage", String(historyPage));
    return `/scan?${params}`;
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <AutoRefresh every={15000} />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 md:text-[28px]">Cek karton</h1>
          <p className="mt-1.5 text-sm text-slate-600">Pilih nomor PO untuk melihat daftar barang dan mulai memindai.</p>
        </div>
        {selected && <a href="#pemindaian-barcode" className="inline-flex h-10 items-center gap-2 rounded-lg bg-navy px-4 text-sm font-medium text-white xl:hidden"><ScanBarcode size={16} aria-hidden="true" /> Buka pemindaian</a>}
      </header>

      {query.removed === "1" && <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">PO sudah dihapus dari daftar.</p>}
      <Card className="grid gap-3 p-4 sm:grid-cols-2 sm:p-5">
        <div><p className="text-xs font-medium text-slate-600">Nama petugas checking</p><p className="break-words font-semibold">{user.name}</p></div>
        <div><p className="text-xs font-medium text-slate-600">Nomor Induk Karyawan (NIK)</p>
          {user.employeeNumber || user.nik ? <p className="break-all font-semibold">{user.employeeNumber || user.nik}</p> : <Link href="/akun" className="text-sm font-medium text-navy-600 underline">Isi NIK di Profil</Link>}
        </div>
      </Card>

      <POUpload />
      <POPicker orders={orders} selectedId={selected?.id} href={href} />

      {selected ? <>
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Card className="min-w-0 space-y-3 p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="break-all font-semibold">{purchaseOrderLabel(selected)}</h2>
                {selected.sourceFileName && <p className="break-all text-sm text-slate-600">{poLabel(selected.poNo)}</p>}
                <p className="mt-1 text-sm text-slate-600">No. urut {poSequence(selected.id)} · {selected.scanned.toLocaleString("id-ID")} dari {selected.total.toLocaleString("id-ID")} barcode dipindai</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {(["xlsx", "csv"] as const).map((format) => <a key={format} download
                  href={`/api/manifest/${selected.shipmentId}?${new URLSearchParams({ format, po: selected.poNo })}`}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 px-2.5 py-2 text-xs font-medium text-navy hover:bg-slate-50">
                    <Download size={14} aria-hidden="true" /> {format === "xlsx" ? "Ekspor Excel" : "Ekspor CSV"}
                </a>)}
                {user.role === "ADMIN" && <DeletePO id={selected.id} label={purchaseOrderLabel(selected)} />}
              </div>
            </div>
            <div className="max-h-[30rem] overflow-auto rounded-lg border border-slate-200">
              <table className="w-full whitespace-nowrap text-left text-sm">
                <caption className="sr-only">Daftar barcode {purchaseOrderLabel(selected)}</caption>
                <thead className="sticky top-0 bg-slate-100 text-xs text-slate-700">
                  <tr>{[...manifestSourceColumns(selected.hasTimestamp), "STATUS"].map((column) =>
                    <th scope="col" key={column} className="px-3 py-2">{column}</th>)}</tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const status = getScanStatus(repeats.get(row.qrCode));
                    return <tr key={row.id} className="border-t border-slate-200">
                      <td className="px-3 py-2">{row.no}</td>
                      <td title={status.label} className={`px-3 py-2 ${status.tone || "bg-white"}`}>
                        <Link href={href(selected, page, row.id)} scroll={false} className="font-mono font-medium underline decoration-slate-400 underline-offset-4" aria-current={item?.id === row.id ? "true" : undefined}>{row.qrCode}</Link>
                      </td>
                      <td className="px-3 py-2">{row.poNo}</td><td className="px-3 py-2">{row.poItem}</td><td className="px-3 py-2">{row.styleCode}</td>
                      <td className="px-3 py-2">{row.size}</td><td className="px-3 py-2">{row.qty}</td>
                      {selected.hasTimestamp && <td className="px-3 py-2">{row.sourceTimestamp}</td>}
                      <td className="px-3 py-2">{status.label}</td>
                    </tr>;
                  })}
                </tbody>
              </table>
            </div>
            {pageCount > 1 && <nav aria-label="Halaman barang" className="flex flex-wrap items-center gap-3 text-sm">
              {page > 1 && <Link href={href(selected, page - 1, item?.id)} scroll={false} className="font-medium text-navy-600 underline">Sebelumnya</Link>}
              <span className="text-slate-600">Halaman {page} dari {pageCount}</span>
              {page < pageCount && <Link href={href(selected, page + 1, item?.id)} scroll={false} className="font-medium text-navy-600 underline">Berikutnya</Link>}
            </nav>}
          </Card>
          <div id="pemindaian-barcode" className="min-w-0 scroll-mt-4 space-y-3">
            {item && <Card className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <span className="min-w-0 break-all">Barcode dipilih <strong>{item.qrCode}</strong></span>
              <Link href={href(selected, page)} scroll={false} className="font-medium text-navy-600 underline">Lepas pilihan</Link>
            </Card>}
            <ScanControls key={`${selected.shipmentId}:${selected.poNo}:${item?.id ?? ""}`} shipmentId={selected.shipmentId} poNo={selected.poNo} expectedBarcode={item?.qrCode} enabled summary={purchaseOrderLabel(selected)} />
          </div>
        </div>
        <POHistory id={selected.id} page={query.historyPage} href={(historyPage) => `${href(selected, page, item?.id, historyPage)}#riwayat-po`} />
      </> : <Card className="p-5 text-sm text-slate-600">{orders.length
        ? "PO yang dibuka tidak aktif. Pilih PO lain untuk melanjutkan."
        : "Belum ada PO aktif. Gunakan Tambah PO untuk mengimpor daftar barang."}</Card>}
    </div>
  );
}
