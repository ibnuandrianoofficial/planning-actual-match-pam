"use client";

import { usePathname } from "next/navigation";
import { LayoutDashboard, ScanBarcode, Users } from "lucide-react";

export default function WarehouseNav() {
  const pathname = usePathname();
  const nav = [
    { href: "/dashboard", label: "Dashboard PO", icon: LayoutDashboard },
    { href: "/scan", label: "Scan", icon: ScanBarcode },
    { href: "/akun", label: "Profil", icon: Users },
  ];
  return (
    <nav aria-label="Navigasi utama" className="flex gap-1 overflow-x-auto px-3 pb-3 md:flex-1 md:flex-col md:overflow-visible md:pt-5">
      {nav.map(({ href, label, icon: Icon }) => {
        const active = pathname === href || pathname.startsWith(href + "/");
        return <a key={href} href={href} aria-current={active ? "page" : undefined}
          className={`flex shrink-0 items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${active ? "bg-white/10 text-white shadow-[inset_3px_0_0_#f59e0b]" : "text-slate-300 hover:bg-white/5 hover:text-white"}`}>
          <Icon size={19} aria-hidden="true" className={active ? "text-orange-300" : "text-slate-400"} />{label}
        </a>;
      })}
    </nav>
  );
}
