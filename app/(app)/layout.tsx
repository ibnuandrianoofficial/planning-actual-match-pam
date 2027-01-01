import { LogOut } from "lucide-react";
import PAMMark from "@/components/PAMMark";
import WarehouseNav from "@/components/WarehouseNav";
import { signOut } from "@/lib/auth";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";
const ROLE: Record<string, string> = { ADMIN: "Admin", SUPERVISOR: "Supervisor", SCANNER: "Scanner" };

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  async function out() { "use server"; await signOut({ redirectTo: "/login" }); }
  return (
    <div className="min-h-screen bg-[#f5f7fa] md:grid md:grid-cols-[220px_minmax(0,1fr)]">
      <aside className="bg-[#10253b] text-white md:sticky md:top-0 md:flex md:h-screen md:flex-col">
        <div className="flex items-center justify-between gap-3 px-4 py-4 md:border-b md:border-white/10 md:px-4 md:py-6">
          <div className="flex items-center gap-3">
            <PAMMark />
            <div><div className="text-sm font-semibold leading-snug text-white">PT Adis Dimension Footwear</div>
            <div className="mt-1 text-xs text-slate-400">Planning Actual Match (PAM)</div></div>
          </div>
          <form action={out} className="shrink-0 md:hidden">
            <button aria-label="Keluar" className="rounded-md p-2 hover:bg-white/15"><LogOut size={18} /></button>
          </form>
        </div>
        <WarehouseNav />
        <form action={out} className="hidden border-t border-white/10 p-3 md:block">
          <div className="mb-2 rounded-md px-3 py-2">
            <p className="break-words text-sm font-medium text-white">{user.name}</p>
            <p className="mt-1 text-xs text-slate-400">{user.superAdmin ? 'Super Admin' : ROLE[user.role]}</p>
          </div>
          <button className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-300 hover:bg-white/10"><LogOut size={18} />Keluar</button>
        </form>
      </aside>
      <main className="min-w-0 p-4 md:p-6 lg:p-8">{children}</main>
    </div>
  );
}
