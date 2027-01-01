import Link from "next/link";
import { recover, requestEmailOtp, resetPasswordWithOtp } from "@/lib/accounts";
import { Field } from "@/components/AccountFields";
import { Button, Card, Input, Label } from "@/components/ui";
import { gmailConfigured } from "@/lib/gmail";

export default async function Forgot({searchParams}:{searchParams:Promise<{pesan?:string}>}){
  const {pesan}=await searchParams;
  return (
    <main className="mx-auto max-w-lg space-y-5 p-6">
      <h1 className="text-2xl font-semibold">Lupa kata sandi</h1>
      {pesan && <p role="status" className="rounded-lg bg-white p-3 text-sm">{pesan}</p>}
      <Card className="space-y-4 p-5">
        <h2 className="font-semibold">Reset melalui email</h2>
        {gmailConfigured() ? <>
          <form action={requestEmailOtp} className="space-y-3">
            <Field name="email" label="Email terdaftar" type="email" autoComplete="email" />
            <Button type="submit" variant="outline">Kirim kode OTP</Button>
          </form>
          <form action={resetPasswordWithOtp} className="space-y-3 border-t border-slate-200 pt-4">
            <Field name="email" label="Email akun untuk reset" type="email" autoComplete="email" />
            <div><Label htmlFor="email-otp">Kode OTP 6 digit</Label>
              <Input id="email-otp" name="otp" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="one-time-code" required />
            </div>
            <Field name="password" label="Kata sandi baru (minimal 8 karakter)" type="password" autoComplete="new-password" />
            <Button type="submit">Reset kata sandi</Button>
          </form>
        </> : <p className="text-sm text-slate-600">Pengiriman OTP belum tersedia. Gunakan opsi pemulihan di bawah.</p>}
      </Card>
      <Card className="p-5">
        <details>
          <summary className="cursor-pointer text-sm font-semibold">Gunakan kode pemulihan</summary>
          <form action={recover} className="mt-3 space-y-3">
            <Field name="email" label="Email akun" type="email" />
            <Field name="code" label="Kode pemulihan sekali pakai" />
            <Field name="password" label="Kata sandi baru (minimal 8 karakter)" type="password" autoComplete="new-password" />
            <Button type="submit">Ganti kata sandi</Button>
          </form>
        </details>
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold">Minta bantuan Super Admin</summary>
          <form action={recover} className="mt-3 space-y-3">
            <input type="hidden" name="mode" value="request" />
            <Field name="email" label="Email untuk permintaan bantuan" type="email" />
            <Button type="submit">Kirim permintaan bantuan</Button>
          </form>
        </details>
      </Card>
      <Link href="/login" className="block text-sm font-medium text-navy-600 underline">Kembali ke login</Link>
    </main>
  );
}
