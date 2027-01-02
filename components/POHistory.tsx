import Link from "next/link";
import type { POEventKind } from "@prisma/client";
import { Card } from "./ui";
import { prisma } from "@/lib/prisma";
import { fmtDateTime } from "@/lib/utils";

const pageSize = 25;
const labels: Record<POEventKind, string> = {
  LEGACY: "Data barang sebelumnya",
  IMPORT: "Ekspor barang",
  SCAN: "Scan berhasil",
  DOUBLE_SCAN: "Double scan",
  REJECTED_SCAN: "Scan ditolak",
  ARCHIVE: "PO dihapus dari daftar aktif",
};

export default async function POHistory({ id, page, href }: {
  id: number;
  page?: string;
  href: (page: number) => string;
}) {
  const count = await prisma.pOEvent.count({ where: { purchaseOrderId: id } });
  const last = Math.max(1, Math.ceil(count / pageSize));
  const requested = Number(page);
  const current = Number.isSafeInteger(requested) ? Math.max(1, Math.min(requested, last)) : 1;
  const entries = await prisma.pOEvent.findMany({
    where: { purchaseOrderId: id },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip: (current - 1) * pageSize,
    take: pageSize,
    include: { user: { select: { name: true } } },
  });
  return (
    <Card id="riwayat-po" className="min-w-0 space-y-3 p-4 sm:p-5">
      <h2 className="font-semibold">Riwayat PO</h2>
      {entries.length ? <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-100"><tr>
            {["Waktu (WIB)", "Kegiatan", "Barcode / keterangan", "Petugas"].map((name) =>
              <th scope="col" key={name} className="whitespace-nowrap px-3 py-2">{name}</th>)}
          </tr></thead>
          <tbody>
            {entries.map((entry) => <tr key={entry.id} className="border-t border-slate-200">
              <td className="whitespace-nowrap px-3 py-2">{fmtDateTime(entry.createdAt)}</td>
              <td className="whitespace-nowrap px-3 py-2">{labels[entry.kind]}</td>
              <td className="min-w-32 break-all px-3 py-2">
                {entry.barcode && <p className="font-mono">{entry.barcode}</p>}
                {entry.itemCount !== null && <p>{entry.itemCount.toLocaleString("id-ID")} barcode</p>}
                {entry.detail && <p>{entry.detail}</p>}
                {!entry.barcode && entry.itemCount === null && !entry.detail && "—"}
              </td>
              <td className="px-3 py-2">{entry.user?.name ?? "—"}</td>
            </tr>)}
          </tbody>
        </table>
      </div> : <p className="text-sm text-slate-600">Belum ada riwayat untuk PO ini.</p>}
      {last > 1 && <nav aria-label="Halaman riwayat PO" className="flex flex-wrap items-center gap-3 text-sm">
        {current > 1 && <Link className="underline" href={href(current - 1)}>Riwayat sebelumnya</Link>}
        <span>Halaman {current} dari {last}</span>
        {current < last && <Link className="underline" href={href(current + 1)}>Riwayat berikutnya</Link>}
      </nav>}
    </Card>
  );
}
