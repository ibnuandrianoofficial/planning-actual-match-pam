import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
const prisma = new PrismaClient();
const env = process.env;
async function main() {
  const ownerEmail = env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const initialPassword = env.SUPER_ADMIN_PASSWORD;
  const initialHash = env.SUPER_ADMIN_PASSWORD_HASH;
  if ((initialPassword || initialHash) && !(await prisma.user.findFirst({ where: { superAdmin: true } }))) {
    if (!ownerEmail) throw new Error("Isi SUPER_ADMIN_EMAIL sebelum menyiapkan Super Admin pertama.");
    if (initialHash && !/^\$2[aby]\$12\$[./A-Za-z0-9]{53}$/.test(initialHash)) {
      throw new Error("SUPER_ADMIN_PASSWORD_HASH harus berupa hash bcrypt dengan cost 12.");
    }
    if (!initialHash && (!initialPassword || initialPassword.length < 8 || Buffer.byteLength(initialPassword) > 72)) {
      throw new Error("Kata sandi super admin minimal 8 karakter dan maksimal 72 byte.");
    }
    const password = initialHash || await bcrypt.hash(initialPassword!, 12);
    await prisma.user.upsert({
      where: { email: ownerEmail },
      create: { name: "Ibnu Andriano", email: ownerEmail, department: "Manajemen", role: "ADMIN", superAdmin: true, password },
      update: { superAdmin: true, approved: true, role: "ADMIN", password, recoveryHash: null, authVersion: { increment: 1 } },
    });
  }
  const users = [
    { name: env.SEED_ADMIN_NAME || "Administrator", email: env.SEED_ADMIN_EMAIL || "admin@warehouse.local", role: "ADMIN" as const, pw: env.SEED_ADMIN_PASSWORD },
    { name: "Supervisor Gudang", email: env.SEED_SUPERVISOR_EMAIL || "supervisor@warehouse.local", role: "SUPERVISOR" as const, pw: env.SEED_SUPERVISOR_PASSWORD },
    { name: "Petugas Scan", email: env.SEED_SCANNER_EMAIL || "scanner@warehouse.local", role: "SCANNER" as const, pw: env.SEED_SCANNER_PASSWORD },
  ];
  for (const u of users) {
    // Di Vercel, akun hanya dibuat jika password diisi lewat Environment Variables (tidak ada password bawaan di production).
    if (!u.pw) { console.log(`Lewati ${u.email}: SEED password belum diisi`); continue; }
    await prisma.user.upsert({
      where: { email: u.email.toLowerCase() },
      update: {},
      create: { name: u.name, email: u.email.toLowerCase(), role: u.role, password: await bcrypt.hash(u.pw, 12) },
    });
    console.log(`Akun siap: ${u.email}`);
  }
}
main().finally(() => prisma.$disconnect());
