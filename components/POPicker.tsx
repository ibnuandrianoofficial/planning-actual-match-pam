import Link from "next/link";
import { Card } from "@/components/ui";
import { PO_WORKSPACE_ID } from "@/lib/po-workspace";
import { poLabel, purchaseOrderLabel, type OrderSummary } from "@/lib/purchase-orders";

export default function POPicker({ orders, selectedId, href }: {
  orders: OrderSummary[];
  selectedId?: number;
  href: (order: OrderSummary) => string;
}) {
  if (!orders.length) return null;
  const repeats = new Map<string, number>();
  const names = new Map<string, number>();
  for (const order of orders) {
    repeats.set(order.poNo, (repeats.get(order.poNo) ?? 0) + 1);
    const label = purchaseOrderLabel(order);
    names.set(label, (names.get(label) ?? 0) + 1);
  }

  return (
    <Card className="space-y-3 p-4 sm:p-5">
      <h2 className="font-semibold">Daftar PO <span className="text-sm font-normal text-slate-500">· {orders.length}</span></h2>
      <nav aria-label="Pilih PO" className="flex gap-2 overflow-x-auto px-1 py-1">
        {orders.map((order) => {
          const selected = order.id === selectedId;
          const label = purchaseOrderLabel(order);
          return (
            <Link key={order.id} href={href(order)} scroll={false} aria-current={selected ? "page" : undefined}
              className={`max-w-[17rem] shrink-0 break-words rounded-lg border px-3 py-2 text-sm font-medium ${selected ? "border-orange-300 bg-orange-50 text-orange-900" : "border-slate-200 text-slate-700 hover:bg-slate-50"}`}>
              {label}
              {order.sourceFileName && (names.get(label) ?? 0) > 1 && <span className="block text-xs font-normal">{poLabel(order.poNo)}</span>}
              {(repeats.get(order.poNo) ?? 0) > 1 && (order.shipmentId === PO_WORKSPACE_ID || !order.sourceFileName) &&
                <span className="block text-xs font-normal">{order.shipmentId === PO_WORKSPACE_ID ? "Daftar lama" : order.source}</span>}
            </Link>
          );
        })}
      </nav>
    </Card>
  );
}
