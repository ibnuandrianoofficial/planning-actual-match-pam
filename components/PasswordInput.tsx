"use client";
import { useId, useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Input } from "./ui";

export default function PasswordInput({ id, className, ...props }: ComponentProps<typeof Input>) {
  const generatedId = useId();
  const [visible, setVisible] = useState(false);
  const inputId = id ?? generatedId;
  const Icon = visible ? EyeOff : Eye;
  return (
    <span className="relative block">
      <Input {...props} id={inputId} type={visible ? "text" : "password"} className={`pr-12 ${className ?? ""}`} />
      <button type="button" aria-controls={inputId} aria-label={visible ? "Sembunyikan kata sandi" : "Tampilkan kata sandi"}
        aria-pressed={visible} onClick={() => setVisible(!visible)}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center rounded text-slate-600 hover:text-navy">
        <Icon size={18} aria-hidden="true" />
      </button>
    </span>
  );
}
