"use server";
import { randomBytes, randomInt, createHash, createHmac, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { requireUser } from "./session";
import { prisma } from "./prisma";
import { rateLimit } from "./ratelimit";
import { gmailConfigured, sendResetOtp } from "./gmail";

const email = z.string().trim().email().max(120).transform(s => s.toLowerCase());
const password = z.string().min(8).refine(s => Buffer.byteLength(s) <= 72);
const profile = z.object({
  name: z.string().trim().min(1).max(100),
  department: z.string().trim().min(1).max(100),
  email,
  employeeNumber: z.string().trim().optional(),
});
const role = z.enum(["SCANNER","SUPERVISOR","ADMIN"]);
const ownerEmail = process.env.SUPER_ADMIN_EMAIL?.trim().toLowerCase();
const note = (path:string, message:string):never => redirect(path+"?pesan="+encodeURIComponent(message));
const digest = (s:string) => createHash("sha256").update(s).digest("hex");
const fields = (fd:FormData) => Object.fromEntries(fd);
const conflict = (e:unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
const invalid = "Periksa nama, bagian, email dan kata sandi (minimal 8 karakter, maksimal 72 byte).";
const activeSuperAdmin = {
  superAdmin: true, role: "ADMIN", approved: true, disabledAt: null, deletedAt: null,
} satisfies Prisma.UserWhereInput;
const resetOtpLimit = 5;
const resetOtpMinutes = 10;
const clearOtp = { resetOtpHash: null, resetOtpExpiresAt: null, resetOtpAttempts: 0 };
const activeAccount = { approved: true, disabledAt: null, deletedAt: null } satisfies Prisma.UserWhereInput;
const otpSecret = () => process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET;
const otpDigest = (secret: string, address: string, issued: Date, code: string) =>
  createHmac("sha256", secret).update(JSON.stringify(["password-reset-otp", address, issued.toISOString(), code])).digest("hex");

async function owner() {
  const u = await requireUser();
  if (!u.superAdmin) throw new Error("Akses khusus super admin");
  return u;
}

async function create(fd:FormData, admin:boolean) {
  const path = admin ? "/akun" : "/daftar";
  const p = profile.extend({password,role:admin ? role : z.literal("SCANNER")}).safeParse({...fields(fd),role:admin ? fd.get("role") : "SCANNER"});
  if (!p.success) return note(path,invalid);
  const {password:pw,...data}=p.data;
  if (data.email===ownerEmail || !rateLimit("create:"+data.email,5,60000)) return note(path,"Email ini tidak dapat didaftarkan saat ini.");
  try {
    await prisma.user.create({data:{...data,password:await bcrypt.hash(pw,12),approved:admin}});
  } catch(e) { if (!conflict(e)) throw e; if(admin) return note(path,"Email sudah digunakan."); }
  revalidatePath("/akun");
  return note(path,admin ? "Akun berhasil ditambahkan." : "Jika email baru, pendaftaran menunggu persetujuan super admin.");
}
export async function register(fd:FormData) {return create(fd,false);}
export async function addUser(fd:FormData) {await owner();return create(fd,true);}

export async function setSuperAdmin(fd: FormData) {
  const actor = await requireUser(["ADMIN"]);
  if (!actor.superAdmin) return note("/akun", "Akses khusus Super Admin.");
  const input = z.object({ id: z.string().min(1), action: z.enum(["promote", "demote", "transfer"]) }).safeParse(fields(fd));
  if (!input.success) return note("/akun", "Tindakan akun tidak valid.");
  const { id, action } = input.data;
  const promote = action !== "demote";

  const result = await prisma.$transaction(async (tx) => {
    // Serialkan perubahan hak akses sebelum menghitung Super Admin yang tersisa.
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(705188, 1)`;
    const active = await tx.user.findMany({
      where: activeSuperAdmin, select: { id: true, authVersion: true },
    });
    if (!active.some((user) => user.id === actor.id && user.authVersion === actor.authVersion)) {
      return "Sesi Super Admin sudah berubah. Silakan masuk kembali.";
    }
    if (!promote && active.length === 1 && active[0].id === id) {
      return "Harus ada minimal satu Super Admin aktif.";
    }
    const alreadySuperAdmin = active.some((user) => user.id === id);
    if (action === "transfer" && id === actor.id) return "Pilih akun lain untuk menerima hak Super Admin.";
    const changed = action === "transfer" && alreadySuperAdmin ? { count: 1 } : await tx.user.updateMany({
      where: {
        id, superAdmin: !promote, approved: true, disabledAt: null, deletedAt: null,
        ...(promote ? {} : { role: "ADMIN" }),
      },
      data: {
        superAdmin: promote, role: "ADMIN", authVersion: { increment: 1 },
        recoveryHash: null, resetRequested: false, ...clearOtp,
      },
    });
    if (!changed.count) return "Hak akses tidak berubah. Periksa status akun lalu muat ulang halaman.";
    if (action === "transfer") {
      await tx.user.update({
        where: { id: actor.id },
        data: { superAdmin: false, authVersion: { increment: 1 }, recoveryHash: null, resetRequested: false, ...clearOtp },
      });
    }
    await tx.activityLog.create({
      data: { userId: actor.id, action: action === "transfer" ? "SUPER_ADMIN_TRANSFER" : promote ? "SUPER_ADMIN_GRANT" : "SUPER_ADMIN_REVOKE", detail: id },
    });
    return null;
  });
  if (result) return note("/akun", result);
  revalidatePath("/akun");
  if (action === "transfer" || id === actor.id) redirect("/login");
  return note("/akun", promote ? "Akun berhasil diangkat menjadi Super Admin." : "Hak Super Admin dicabut. Akun kini menjadi Admin.");
}

export async function setMemberActive(fd: FormData) {
  const actor = await requireUser(["ADMIN"]);
  const input = z.object({ id: z.string().min(1), action: z.enum(["enable", "disable"]) }).safeParse(fields(fd));
  if (!input.success || input.data.id === actor.id) return note("/akun", "Tindakan akun tidak valid.");

  const { id, action } = input.data;
  const enabling = action === "enable";
  const changed = await prisma.$transaction(async (tx) => {
    const result = await tx.user.updateMany({
      where: {
        id,
        approved: true,
        superAdmin: false,
        deletedAt: null,
        disabledAt: enabling ? { not: null } : null,
        ...(actor.superAdmin ? {} : { role: { in: ["SCANNER", "SUPERVISOR"] } }),
      },
      data: {
        disabledAt: enabling ? null : new Date(),
        authVersion: { increment: 1 },
        recoveryHash: null,
        resetRequested: false,
        ...clearOtp,
      },
    });
    if (result.count) {
      await tx.activityLog.create({
        data: { userId: actor.id, action: enabling ? "USER_ENABLE" : "USER_DISABLE", detail: id },
      });
    }
    return result.count;
  });
  if (!changed) return note("/akun", "Status anggota tidak dapat diubah.");
  revalidatePath("/akun");
  return note("/akun", enabling ? "Anggota diaktifkan kembali." : "Anggota dinonaktifkan.");
}

export async function deleteInactiveMember(fd: FormData) {
  const actor = await owner();
  const id = String(fd.get("id") || "");
  if (!id || id === actor.id) return note("/akun", "Tindakan akun tidak valid.");

  const changed = await prisma.$transaction(async (tx) => {
    const result = await tx.user.updateMany({
      where: { id, superAdmin: false, disabledAt: { not: null }, deletedAt: null },
      data: {
        deletedAt: new Date(), approved: false, authVersion: { increment: 1 },
        name: "Akun dihapus", email: `deleted-${randomBytes(16).toString("hex")}@member.invalid`,
        password: "", department: "", nik: "", employeeNumber: "", recoveryHash: null, resetRequested: false, lastSeenAt: null,
        ...clearOtp, resetOtpSentAt: null,
      },
    });
    if (result.count) {
      await tx.activityLog.create({ data: { userId: actor.id, action: "USER_DELETE", detail: id } });
    }
    return result.count;
  });
  if (!changed) return note("/akun", "Hanya akun nonaktif yang dapat dihapus.");
  revalidatePath("/akun");
  return note("/akun", "Akun nonaktif telah dihapus.");
}

export async function editUser(fd:FormData) {
  const actor=await requireUser();
  const id=String(fd.get("id")||"");
  const self=id===actor.id;
  if (!self && !actor.superAdmin) throw new Error("Akses ditolak");
  const target=await prisma.user.findUnique({where:{id,deletedAt:null}});
  if (!target) return note("/akun","Akun tidak ditemukan.");
  if (!self && target.superAdmin) return note("/akun", "Profil Super Admin hanya dapat diubah oleh pemilik akun.");
  if (self && !(await bcrypt.compare(String(fd.get("current")||""),target.password))) return note("/akun","Kata sandi saat ini salah.");
  const parsed=profile.extend({password:z.union([z.literal(""),password])}).safeParse(fields(fd));
  if(!parsed.success) return note("/akun",invalid);
  const {password:pw,...data}=parsed.data;
  if(data.email===ownerEmail && data.email!==target.email && !target.superAdmin) return note("/akun","Email ini khusus super admin.");
  const credentials=pw!=="" || data.email!==target.email;
  const nextRole=self ? target.role : role.parse(fd.get("role"));
  const invalidate=credentials || nextRole!==target.role;
  try {
    const result=await prisma.user.updateMany({where:{id,deletedAt:null,authVersion:target.authVersion,...(!self ? {superAdmin:false} : {})},data:{
      ...data,...(data.employeeNumber !== undefined ? {nik:""} : {}),role:nextRole,...(!self ? {approved:true} : {}),
      ...(invalidate ? {authVersion:{increment:1}} : {}),
      ...(invalidate ? {recoveryHash:null,resetRequested:false,...clearOtp} : {}),
      ...(pw ? {password:await bcrypt.hash(pw,12)} : {}),
    }});
    if (!result.count) return note("/akun","Akun telah berubah. Muat ulang lalu coba lagi.");
  } catch(e) {if(conflict(e)) return note("/akun","Email sudah digunakan.");throw e;}
  revalidatePath("/akun");
  if(self && invalidate) redirect("/login");
  return note("/akun","Akun berhasil disimpan.");
}

export async function recoveryCode(_:string,fd:FormData) {
  const actor=await requireUser();
  const u=await prisma.user.findUniqueOrThrow({where:{id:actor.id}});
  if(!await bcrypt.compare(String(fd.get("current")||""),u.password)) return "Kata sandi saat ini salah.";
  const code=randomBytes(16).toString("hex");
  const saved=await prisma.user.updateMany({where:{id:u.id,authVersion:actor.authVersion},data:{recoveryHash:digest(code)}});
  return saved.count ? code : "Silakan masuk kembali.";
}

export async function requestEmailOtp(fd: FormData) {
  const path = "/lupa-password";
  const address = email.safeParse(fd.get("email"));
  if (!address.success) return note(path, "Periksa alamat email.");
  const secret = otpSecret();
  if (!secret || !gmailConfigured()) return note(path, "Pengiriman OTP belum tersedia. Gunakan kode pemulihan atau hubungi Super Admin.");
  const sentMessage = "Jika akun aktif, kode OTP akan dikirim ke email terdaftar. Periksa juga folder Spam.";
  if (!rateLimit(`email-otp:${address.data}`, 5, 10 * 60_000)) return note(path, sentMessage);

  const issued = new Date();
  const code = String(randomInt(1_000_000)).padStart(6, "0");
  const hash = otpDigest(secret, address.data, issued, code);
  const saved = await prisma.user.updateMany({
    where: {
      email: address.data, ...activeAccount,
      OR: [{ resetOtpSentAt: null }, { resetOtpSentAt: { lte: new Date(issued.getTime() - 60_000) } }],
    },
    data: {
      resetOtpHash: hash, resetOtpSentAt: issued, resetOtpAttempts: 0,
      resetOtpExpiresAt: new Date(issued.getTime() + resetOtpMinutes * 60_000),
    },
  });
  if (saved.count) after(async () => {
    try {
      await sendResetOtp(address.data, code, resetOtpMinutes);
    } catch {
      console.error("Pengiriman kode reset melalui Gmail gagal.");
      await prisma.user.updateMany({ where: { email: address.data, resetOtpHash: hash }, data: clearOtp });
    }
  });
  return note(path, sentMessage);
}

export async function resetPasswordWithOtp(fd: FormData) {
  const path = "/lupa-password";
  const address = email.safeParse(fd.get("email"));
  const code = String(fd.get("otp") ?? "").trim();
  const pw = password.safeParse(fd.get("password"));
  const invalidOtp = "Kode OTP salah, kedaluwarsa, atau sudah digunakan. Minta kode baru bila diperlukan.";
  if (!address.success || !/^\d{6}$/.test(code)) return note(path, "Masukkan email dan kode OTP 6 digit.");
  if (!pw.success) return note(path, "Kata sandi baru minimal 8 karakter dan maksimal 72 byte.");
  const secret = otpSecret();
  if (!secret || !rateLimit(`verify-email-otp:${address.data}`, 15, 60_000)) return note(path, invalidOtp);

  const candidate = await prisma.user.findFirst({
    where: {
      email: address.data, ...activeAccount, resetOtpExpiresAt: { gt: new Date() },
      resetOtpAttempts: { lt: resetOtpLimit },
    },
    select: { id: true, authVersion: true, resetOtpHash: true, resetOtpSentAt: true },
  });
  if (!candidate?.resetOtpHash || !candidate.resetOtpSentAt) return note(path, invalidOtp);
  const where = {
    id: candidate.id, email: address.data, authVersion: candidate.authVersion, ...activeAccount,
    resetOtpHash: candidate.resetOtpHash, resetOtpAttempts: { lt: resetOtpLimit },
  };
  const expected = otpDigest(secret, address.data, candidate.resetOtpSentAt, code);
  if (!timingSafeEqual(Buffer.from(expected, "hex"), Buffer.from(candidate.resetOtpHash, "hex"))) {
    await prisma.user.updateMany({
      where: { ...where, resetOtpExpiresAt: { gt: new Date() } },
      data: { resetOtpAttempts: { increment: 1 } },
    });
    return note(path, invalidOtp);
  }
  const hashedPassword = await bcrypt.hash(pw.data, 12);
  const changed = await prisma.user.updateMany({
    where: { ...where, resetOtpExpiresAt: { gt: new Date() } },
    data: {
      password: hashedPassword, ...clearOtp, recoveryHash: null,
      resetRequested: false, authVersion: { increment: 1 },
    },
  });
  return note(path, changed.count ? "Kata sandi berhasil diganti. Silakan masuk." : invalidOtp);
}

export async function recover(fd:FormData) {
  const addr=email.safeParse(fd.get("email"));
  const path="/lupa-password";
  if(!addr.success) return note(path,"Periksa alamat email.");
  if(!rateLimit("recover:"+addr.data,8,60000)) return note(path,"Coba lagi setelah satu menit.");
  if(fd.get("mode")==="request"){
    await prisma.user.updateMany({where:{email:addr.data,approved:true,disabledAt:null},data:{resetRequested:true}});
    return note(path,"Jika akun aktif, permintaan akan terlihat oleh super admin.");
  }
  const pw=password.safeParse(fd.get("password"));
  if(!pw.success) return note(path,invalid);
  const code=String(fd.get("code")||"").trim();
  const where={email:addr.data,approved:true,disabledAt:null,recoveryHash:digest(code)};
  if (!/^[0-9a-f]{32}$/.test(code) || !await prisma.user.findFirst({where,select:{id:true}})) return note(path,"Kode pemulihan tidak berlaku.");
  const changed=await prisma.user.updateMany({where,data:{password:await bcrypt.hash(pw.data,12),recoveryHash:null,resetRequested:false,authVersion:{increment:1},...clearOtp}});
  if(!changed.count) return note(path,"Kode pemulihan tidak berlaku.");
  return note(path,"Kata sandi berhasil diganti. Silakan masuk.");
}
