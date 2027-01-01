import { redirect } from "next/navigation";
import Link from "next/link";
import { AuthError } from "next-auth";
import { signIn } from "@/lib/auth";
import PasswordInput from "@/components/PasswordInput";
import PAMMark from "@/components/PAMMark";
import { Button, Input, Label } from "@/components/ui";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; shipment?: string }> }) {
  const { error, shipment } = await searchParams;
  const shipmentId = typeof shipment === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(shipment) ? shipment : "";
  async function login(fd: FormData) {
    "use server";
    try {
      await signIn("credentials", {
        email: String(fd.get("email")),
        password: String(fd.get("password")),
        redirectTo: shipmentId ? `/scan?shipment=${shipmentId}` : "/dashboard",
      });
    } catch (e) {
      if (e instanceof AuthError) redirect(shipmentId ? `/login?error=1&shipment=${shipmentId}` : "/login?error=1");
      throw e;
    }
  }
  return (
    <main className="min-h-screen bg-slate-50 md:grid md:grid-cols-2">
      <section className="relative flex flex-col overflow-hidden bg-navy-900 px-6 py-7 text-white md:px-10 md:py-10 lg:px-16">
        <div className="flex items-center gap-3">
          <PAMMark />
          <p className="font-semibold">PT Adis Dimension Footwear</p>
        </div>
        <div className="my-auto max-w-xl pt-8 md:py-14">
          <h1 className="max-w-[13ch] text-pretty text-3xl font-semibold leading-tight tracking-tight lg:text-5xl">Planning Actual Match (PAM)</h1>
          <p className="mt-4 max-w-sm text-sm leading-relaxed text-slate-300 md:text-base">Impor daftar barang, pindai barcode, dan lihat hasil pengecekan per PO.</p>
        </div>
      </section>
      <section className="flex items-center justify-center px-5 py-7 sm:px-10 md:py-10">
        <form action={login} className="w-full max-w-md space-y-5 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-navy sm:text-3xl">Masuk ke PAM</h2>
          </div>
          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">Email atau kata sandi tidak valid, atau akun belum aktif. Hubungi Super Admin jika memerlukan bantuan.</p>}
          <div><Label htmlFor="email" className="mb-2 text-sm text-slate-700">Email</Label><Input id="email" name="email" type="email" required autoComplete="email" placeholder="nama@email.com" className="h-12 rounded-lg" /></div>
          <div><Label htmlFor="password" className="mb-2 text-sm text-slate-700">Kata sandi</Label><PasswordInput id="password" name="password" required autoComplete="current-password" placeholder="Masukkan kata sandi" className="h-12 rounded-lg" /></div>
          <Button type="submit" className="h-12 w-full rounded-lg bg-orange-700 text-base hover:bg-orange-800">Masuk</Button>
          <div className="flex flex-wrap justify-between gap-3 text-sm font-medium text-navy-600"><Link href="/daftar" className="hover:underline">Daftar akun</Link><Link href="/lupa-password" className="hover:underline">Lupa kata sandi?</Link></div>
          <p className="border-t border-slate-100 pt-4 text-xs leading-relaxed text-slate-600">Akun baru bisa digunakan setelah disetujui Super Admin.</p>
        </form>
      </section>
    </main>
  );
}
