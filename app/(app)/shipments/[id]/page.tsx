import { redirect } from "next/navigation";

export default async function Shipment({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/scan?${new URLSearchParams({ shipment: id })}`);
}
