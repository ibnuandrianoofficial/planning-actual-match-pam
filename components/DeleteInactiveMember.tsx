"use client";

import { deleteInactiveMember } from "@/lib/accounts";
import { Button } from "@/components/ui";

export default function DeleteInactiveMember({ id, name }: { id: string; name: string }) {
  return (
    <form action={deleteInactiveMember} className="mt-4 space-y-2 border-t border-slate-200 pt-4"
      onSubmit={(event) => {
        if (!confirm(`Hapus permanen akun ${name}? Riwayat scan tersimpan dengan nama Akun dihapus.`)) event.preventDefault();
      }}>
      <input type="hidden" name="id" value={id} />
      <p className="text-sm text-slate-600">Penghapusan permanen. Riwayat scan tampil dengan nama Akun dihapus.</p>
      <Button variant="danger" type="submit">Hapus akun nonaktif</Button>
    </form>
  );
}
