import { timingSafeEqual } from "node:crypto";
import { purgeExpiredPurchaseOrders } from "@/lib/po-retention";

export const runtime = "nodejs";
const interval = 60 * 60 * 1000;
let lastRun = 0;
let running = false;

export async function POST(request: Request) {
  const secret = process.env.PO_RETENTION_SECRET;
  if (!secret) return new Response(null, { status: 503 });
  const expected = Buffer.from(`Bearer ${secret}`);
  const provided = Buffer.from(request.headers.get("authorization") ?? "");
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) {
    return new Response(null, { status: 401 });
  }
  if (running || Date.now() - lastRun < interval) return new Response(null, { status: 204 });
  running = true;
  try {
    for (let i = 0; i < 10; i++) {
      if (!await purgeExpiredPurchaseOrders()) break;
    }
    lastRun = Date.now();
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("Pembersihan PO gagal", error);
    return new Response(null, { status: 500 });
  } finally {
    running = false;
  }
}
