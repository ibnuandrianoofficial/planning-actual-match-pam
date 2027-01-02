import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
export const cn = (...i: ClassValue[]) => twMerge(clsx(i));
const TZ = "Asia/Jakarta";
const DAY = 24 * 3600e3;
const WIB_OFFSET = 7 * 3600e3;
export const dateKeyWIB = (d: Date) => new Date(d.getTime() + WIB_OFFSET).toISOString().slice(0, 10);
export const fmtDate = (d: Date | string) => new Date(d).toLocaleDateString("id-ID", { timeZone: TZ, day: "2-digit", month: "short", year: "numeric" });
export const fmtTime = (d: Date | string) => new Date(d).toLocaleTimeString("id-ID", { timeZone: TZ, hour12: false });
export const fmtDateTime = (d: Date | string) => `${fmtDate(d)} ${fmtTime(d)}`;
export function startOfTodayWIB(now = new Date()) {
  const w = new Date(now.getTime() + WIB_OFFSET);
  w.setUTCHours(0, 0, 0, 0);
  return new Date(w.getTime() - WIB_OFFSET);
}
export const nextMidnightWIB = (now = new Date()) => new Date(startOfTodayWIB(now).getTime() + DAY);
export const STATUS_LABEL: Record<string, string> = { OPEN: "Dibuka", LOADING: "Sedang loading", COMPLETED: "Selesai", CANCELLED: "Dibatalkan" };
