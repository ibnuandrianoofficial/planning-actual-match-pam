import Link from "next/link";
import POHistory from "@/components/POHistory";
import POPicker from "@/components/POPicker";
import DeletePO from "@/components/DeletePO";
import AutoRefresh from "@/components/AutoRefresh";
import { restorePurchaseOrder } from "@/lib/actions";
import { Card } from "@/components/ui";
import { manifestSourceColumns, manifestValues } from "@/lib/manifest";
import { prisma } from "@/lib/prisma";
import { listPurchaseOrders, poLabel, poSequence, purchaseOrderLabel, scannableOrders, scanEnabled, scanPoHref } from "@/lib/purchase-orders";
import { requireUser } from "@/lib/session";
import { dateKeyWIB, fmtDate } from "@/lib/utils";

const pageSize = 50;
const number = (value: number) => value.toLocaleString("id-ID");
const messages: Record<string, string> = {
  restored: "PO sudah aktif kembali. Anda dapat mengunggah ulang Excel atau CSV.",
  deleted: "PO dan riwayatnya sudah dihapus.",
  active: "PO ini sudah aktif.",
  missing: "PO sudah tidak tersedia.",
  conflict: "PO atau barcode ini sudah dipakai di daftar Scan. Periksa daftar sebelum mengaktifkan kembali.",
  workspace: "Daftar Scan sedang tidak tersedia.",
};

export default async function Dashboard({ searchParams }: {
  searchParams: Promise<{ po?: string; page?: string; historyPage?: string; previous?: string; result?: string; date?: string }>;
}) {
  const user = await requireUser();
  const query = await searchParams;
  const orders = await listPurchaseOrders();
  const choices = scannableOrders(orders);
  const previous = orders.filter((order) => !scanEnabled(order));
  const dates = [...new Map(previous.map((order) => [dateKeyWIB(order.createdAt), fmtDate(order.createdAt)]))];
  const date = typeof query.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(query.date) ? query.date : "";
  const archives = date ? previous.filter((order) => dateKeyWIB(order.createdAt) === date) : previous;
  const selected = query.po ? orders.find((order) => String(order.id) === query.po) : choices[0];
  const columns = manifestSourceColumns(selected?.hasTimestamp ?? false);
  const last = Math.max(1, Math.ceil((selected?.total ?? 0) / pageSize));
  const requested = Number(query.page);
  const page = Number.isSafeInteger(requested) ? Math.max(1, Math.min(requested, last)) : 1;
  const rows = selected ? await prisma.manifestItem.findMany({
    where: { shipmentId: selected.shipmentId, poNo: selected.poNo },
    orderBy: [{ no: "asc" }, { qrCode: "asc" }],
    skip: (page - 1) * pageSize, take: pageSize,
  }) : [];

  function detailHref(id: number, itemPage = 1, historyPage?: number) {
    const params = new URLSearchParams({ po: String(id) });
    if (query.previous === "1") params.set("previous", "1");
    if (date) params.set("date", date);
    if (itemPage > 1) params.set("page", String(itemPage));
    if (historyPage) params.set("historyPage", String(historyPage));
    return `/dashboard?${params}#${historyPage ? "riwayat-po" : "data-po"}`;
  }

  return (
    <section className="space-y-5">
      <AutoRefresh />
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-navy">Dashboard PO</h1>
          <p className="mt-1 text-sm text-slate-600">Pilih nomor PO untuk melihat data barang yang diimpor.</p>
        </div>
        <Link href="/scan" className="rounded-lg bg-orange-700 px-4 py-2 text-sm font-medium text-white hover:bg-orange-800">Buka Scan</Link>
      </header>

      <POPicker orders={choices} selectedId={selected?.id} href={(order) => detailHref(order.id)} />
      {query.result && Object.hasOwn(messages, query.result) && <p role="status" className="rounded-lg border border-slate-200 bg-white p-3 text-sm">{messages[query.result]}</p>}
      <details id="previous-po" className="rounded-xl border border-slate-200 bg-white p-4" open={query.previous === "1" || Boolean(selected && !scanEnabled(selected))}>
        <summary className="cursor-pointer font-medium">PO sebelumnya</summary>
        <div className="mt-3 space-y-2">
          {(dates.length > 0 || date) && <form action="/dashboard#previous-po" className="mb-4 flex flex-wrap items-end gap-2">
            <input type="hidden" name="previous" value="1" />
            <label className="flex flex-col gap-1 text-sm font-medium">Tanggal impor (WIB)
              <select name="date" defaultValue={date} className="rounded-md border border-slate-300 bg-white px-3 py-2">
                <option value="">Semua tanggal</option>
                {date && !dates.some(([key]) => key === date) && <option value={date}>{date}</option>}
                {dates.sort(([a], [b]) => b.localeCompare(a)).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
              </select>
            </label>
            <button type="submit" className="rounded-md bg-navy px-3 py-2 text-sm font-medium text-white">Tampilkan</button>
          </form>}
          {archives.length ? archives.map((order) => (
            <div key={order.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm">
              <div className="min-w-0">
                <Link className="break-all underline" href={`/dashboard?${new URLSearchParams({ previous: "1", po: String(order.id), ...(date ? { date } : {}) })}#data-po`}>{purchaseOrderLabel(order)} <span className="text-slate-600">· {order.sourceFileName ? `${poLabel(order.poNo)} · ` : ""}{poSequence(order.id)}</span></Link>
                <p className="mt-1 text-xs text-slate-600">Impor {fmtDate(order.createdAt)}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <form action={restorePurchaseOrder}>
                  <input type="hidden" name="id" value={order.id} />
                  <button type="submit" className="rounded-md border border-slate-300 px-2.5 py-2 text-xs font-medium hover:bg-slate-50">Aktifkan Kembali</button>
                </form>
                {user.role === "ADMIN" && <DeletePO id={order.id} label={purchaseOrderLabel(order)} previous />}
              </div>
            </div>
          )) : <p className="text-sm text-slate-600">{date ? "Tidak ada PO pada tanggal impor ini." : "Belum ada PO sebelumnya yang tersimpan."}</p>}
        </div>
      </details>
      {!selected && <Card className="p-5 text-sm text-slate-600">{choices.length
        ? "PO yang dibuka tidak tersedia. Pilih PO lain untuk melihat daftarnya."
        : "Belum ada PO. Gunakan Tambah PO di halaman Scan."}</Card>}
      {selected && <>
        <Card id="data-po" className="min-w-0 scroll-mt-4 space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="break-all font-semibold">{purchaseOrderLabel(selected)}</h2>
              {selected.sourceFileName && <p className="break-all text-sm text-slate-600">{poLabel(selected.poNo)}</p>}
              <p className="mt-1 text-sm text-slate-600">No. urut {poSequence(selected.id)} · {number(selected.scanned)} dari {number(selected.total)} barcode diperiksa · {number(selected.quantity)} barang</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {!selected.archivedAt && (["xlsx", "csv"] as const).map((format) => <a key={format} download
                href={`/api/manifest/${selected.shipmentId}?${new URLSearchParams({ format, po: selected.poNo })}`}
                className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-50">
                {format === "xlsx" ? "Ekspor Excel" : "Ekspor CSV"}
              </a>)}
              {scanEnabled(selected) && <Link href={scanPoHref(selected)} className="rounded-md bg-navy px-3 py-2 text-sm font-medium text-white">Cek barang</Link>}
            </div>
          </div>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full whitespace-nowrap text-left text-sm">
              <caption className="sr-only">Isi file {purchaseOrderLabel(selected)}</caption>
              <thead className="bg-slate-100"><tr>
                {columns.map((column) => <th key={column} scope="col" className="px-3 py-2">{column}</th>)}
              </tr></thead>
              <tbody>
                {rows.map((row) => <tr key={row.id} className="border-t border-slate-200">
                  {manifestValues(row, selected.hasTimestamp).map((value, index) => <td key={columns[index]} className={`px-3 py-2 ${index === 1 ? "font-mono" : ""}`}>{value}</td>)}
                </tr>)}
              </tbody>
            </table>
          </div>
          {last > 1 && <nav aria-label="Halaman barang" className="flex flex-wrap items-center gap-3 text-sm">
            {page > 1 && <Link href={detailHref(selected.id, page - 1)} className="underline">Sebelumnya</Link>}
            <span className="text-slate-600">Halaman {page} dari {last}</span>
            {page < last && <Link href={detailHref(selected.id, page + 1)} className="underline">Berikutnya</Link>}
          </nav>}
        </Card>
        <POHistory id={selected.id} page={query.historyPage} href={(historyPage) => detailHref(selected.id, page, historyPage)} />
      </>}
    </section>
  );
}
