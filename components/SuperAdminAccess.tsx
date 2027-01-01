"use client";

import { setSuperAdmin } from "@/lib/accounts";
import { Button } from "@/components/ui";

const labels = {
  promote: "Angkat jadi Super Admin",
  demote: "Cabut hak Super Admin",
  transfer: "Alihkan Super Admin saya",
};

export default function SuperAdminAccess({ id, name, action }: { id: string; name: string; action: keyof typeof labels }) {
  return (
    <form action={setSuperAdmin} onSubmit={(event) => {
      const message = action === "transfer"
        ? `Alihkan hak Super Admin Anda kepada ${name}? Akun Anda akan menjadi Admin dan kedua akun harus masuk kembali.`
        : action === "promote"
          ? `Angkat ${name} menjadi Super Admin?`
          : `Cabut hak Super Admin dari ${name}? Akun ini akan menjadi Admin.`;
      if (!confirm(message)) event.preventDefault();
    }}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="action" value={action} />
      <Button variant="outline" type="submit">{labels[action]}</Button>
    </form>
  );
}
