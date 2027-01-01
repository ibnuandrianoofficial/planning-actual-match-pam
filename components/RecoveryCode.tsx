"use client";
import { useActionState } from "react";
import { recoveryCode } from "@/lib/accounts";
import { Button } from "./ui";
import { Field } from "./AccountFields";
export default function RecoveryCode(){
  const [code,action,pending]=useActionState(recoveryCode,"");
  return <form action={action} className="space-y-3"><h2 className="font-semibold">Kode pemulihan akun</h2><p className="text-sm">Simpan kode di tempat pribadi. Kode baru menggantikan kode sebelumnya dan dapat digunakan sekali.</p><Field name="current" label="Konfirmasi kata sandi" type="password" autoComplete="current-password"/><Button disabled={pending}>Buat kode pemulihan</Button>{code && <output className="block break-all font-mono" aria-live="polite">{code}</output>}</form>;
}
