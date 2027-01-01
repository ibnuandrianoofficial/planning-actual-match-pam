import type { Metadata, Viewport } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "PT Adis Dimension Footwear · Planning Actual Match (PAM)", description: "Pengecekan barang dan riwayat pemindaian per PO" };
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b2545" };
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="id"><body>{children}</body></html>;
}
