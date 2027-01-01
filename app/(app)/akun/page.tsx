import { requireUser } from "@/lib/session";
import { prisma } from "@/lib/prisma";
import { addUser, editUser, setMemberActive } from "@/lib/accounts";
import { Button, Card } from "@/components/ui";
import { Field, ProfileFields, RoleField } from "@/components/AccountFields";
import RecoveryCode from "@/components/RecoveryCode";
import DeleteInactiveMember from "@/components/DeleteInactiveMember";
import SuperAdminAccess from "@/components/SuperAdminAccess";

export default async function Accounts({ searchParams }: { searchParams: Promise<{ pesan?: string }> }) {
  const user = await requireUser();
  const { pesan } = await searchParams;
  const canManage = user.role === "ADMIN";
  const [members, superAdmins] = await Promise.all([canManage ? prisma.user.findMany({
    where: {
      id: { not: user.id },
      superAdmin: false,
      deletedAt: null,
      ...(user.superAdmin ? {} : { approved: true, role: { in: ["SCANNER", "SUPERVISOR"] } }),
    },
    orderBy: [{ resetRequested: "desc" }, { approved: "asc" }, { name: "asc" }],
    select: { id: true, name: true, email: true, department: true, nik: true, employeeNumber: true, role: true, approved: true, disabledAt: true, resetRequested: true },
  }) : [], user.superAdmin ? prisma.user.findMany({
    where: { superAdmin: true, role: "ADMIN", approved: true, disabledAt: null, deletedAt: null },
    orderBy: { name: "asc" },
    select: { id: true, name: true, email: true },
  }) : []]);

  return (
    <section className="max-w-3xl space-y-5">
      <h1 className="text-2xl font-semibold">{canManage ? "Kelola akun" : "Akun saya"}</h1>
      {pesan && <p role="status">{pesan}</p>}
      <Card className="p-5">
        <form action={editUser} className="space-y-3">
          <h2 className="font-semibold">Profil saya</h2>
          <input type="hidden" name="id" value={user.id} />
          <ProfileFields user={user} />
          <Field name="current" label="Kata sandi saat ini" type="password" autoComplete="current-password" />
          <Field name="password" label="Kata sandi baru (opsional, minimal 8 karakter)" type="password" required={false} autoComplete="new-password" />
          <Button>Simpan profil</Button>
        </form>
      </Card>
      <Card className="p-5"><RecoveryCode /></Card>
      {user.superAdmin && (
        <Card className="space-y-3 p-5">
          <h2 className="font-semibold">Super Admin aktif</h2>
          <p className="text-sm text-slate-600">Minimal satu Super Admin harus tetap aktif.</p>
          <ul className="divide-y divide-slate-200">
            {superAdmins.map((admin) => (
              <li key={admin.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 break-words">
                  <p className="font-medium">{admin.name}{admin.id === user.id ? " (Anda)" : ""}</p>
                  <p className="text-sm text-slate-600">{admin.email}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {admin.id !== user.id && <SuperAdminAccess id={admin.id} name={admin.name} action="transfer" />}
                  {superAdmins.length > 1 && <SuperAdminAccess id={admin.id} name={admin.name} action="demote" />}
                </div>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {user.superAdmin && (
        <Card className="p-5">
          <details>
            <summary className="font-semibold">Tambah pengguna</summary>
            <form action={addUser} className="mt-3 space-y-3">
              <ProfileFields />
              <RoleField />
              <Field name="password" label="Kata sandi awal (minimal 8 karakter)" type="password" autoComplete="new-password" />
              <Button>Tambah akun</Button>
            </form>
          </details>
        </Card>
      )}
      {canManage && <h2 className="font-semibold">Pengguna lainnya</h2>}
      {members.map((member) => {
        const status = member.disabledAt ? "Nonaktif" : !member.approved ? "Menunggu persetujuan" : member.resetRequested ? "Meminta reset sandi" : "Aktif";
        return (
          <Card className="p-4" key={member.id}>
            <details>
              <summary>{member.name} · {member.email} · {member.department || "Bagian belum diisi"} · {status}</summary>
              {user.superAdmin && (
                <form action={editUser} className="mt-4 space-y-3">
                  <input type="hidden" name="id" value={member.id} />
                  <ProfileFields user={member} />
                  <RoleField value={member.role} />
                  <Field name="password" label="Ganti kata sandi pengguna (opsional, minimal 8 karakter)" required={false} type="password" autoComplete="new-password" />
                  <Button>{member.approved ? "Simpan pengguna" : "Setujui akun"}</Button>
                </form>
              )}
              {member.approved && (
                <form action={setMemberActive} className="mt-4 space-y-2">
                  <input type="hidden" name="id" value={member.id} />
                  <input type="hidden" name="action" value={member.disabledAt ? "enable" : "disable"} />
                  <p className="text-sm text-slate-600">{member.disabledAt ? "Anggota dapat masuk kembali setelah diaktifkan." : "Menonaktifkan anggota akan mengakhiri sesinya dan mencabut akses impor dan scan."}</p>
                  <Button variant={member.disabledAt ? "outline" : "danger"}>{member.disabledAt ? "Aktifkan kembali" : "Nonaktifkan anggota"}</Button>
                </form>
              )}
              {user.superAdmin && member.approved && !member.disabledAt && (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-200 pt-4">
                  <SuperAdminAccess id={member.id} name={member.name} action="promote" />
                  <SuperAdminAccess id={member.id} name={member.name} action="transfer" />
                </div>
              )}
              {user.superAdmin && member.disabledAt && <DeleteInactiveMember id={member.id} name={member.name} />}
            </details>
          </Card>
        );
      })}
    </section>
  );
}
