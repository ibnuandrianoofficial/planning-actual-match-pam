"use client";

import { deletePurchaseOrder } from "@/lib/actions";

export default function DeletePO({ id, label, previous = false }: { id: number; label: string; previous?: boolean }) {
  return (
    <form action={deletePurchaseOrder} onSubmit={(event) => {
      if (!confirm(`Hapus ${label} secara permanen? Daftar barang dan riwayat scan PO ini akan ikut terhapus.`)) event.preventDefault();
    }}>
      <input type="hidden" name="id" value={id} />
      {previous && <input type="hidden" name="from" value="previous" />}
      <button type="submit" className="rounded-md border border-red-200 px-2.5 py-2 text-xs font-medium text-red-800 hover:bg-red-50">{previous ? "Hapus Permanen" : "Hapus PO"}</button>
    </form>
  );
}
