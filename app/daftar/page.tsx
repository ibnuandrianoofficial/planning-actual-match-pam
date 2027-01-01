import Link from "next/link";
import { register } from "@/lib/accounts";
import { Field,ProfileFields } from "@/components/AccountFields";
import { Button } from "@/components/ui";
import PAMMark from "@/components/PAMMark";
export default async function Register({searchParams}:{searchParams:Promise<{pesan?:string}>}){
  const {pesan}=await searchParams;
  return <main className="mx-auto max-w-md space-y-5 p-6"><div className="flex items-center gap-3 font-semibold"><PAMMark />PT Adis Dimension Footwear</div><h1 className="text-2xl font-semibold">Daftar akun</h1><p>Super admin akan memeriksa bagian dan hak akses Anda sebelum akun aktif.</p>{pesan && <p role="status">{pesan}</p>}<form action={register} className="space-y-3"><ProfileFields/><Field name="password" label="Kata sandi baru (minimal 8 karakter)" type="password" autoComplete="new-password"/><Button>Daftar</Button></form><Link className="block underline" href="/login">Kembali ke login</Link></main>;
}
