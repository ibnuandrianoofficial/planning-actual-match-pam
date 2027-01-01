export const scanStatuses = {
  pending: { label: "Belum dipindai", tone: "", fill: null },
  scanned: { label: "Sudah dipindai", tone: "bg-emerald-200 text-emerald-950", fill: "FFA7F3D0" },
  duplicate: { label: "Double scan", tone: "bg-yellow-200 text-yellow-950", fill: "FFFEF08A" },
};

export function getScanStatus(duplicateCount?: number) {
  if (duplicateCount === undefined) return scanStatuses.pending;
  return duplicateCount > 0 ? scanStatuses.duplicate : scanStatuses.scanned;
}

export function barcodeBackground(fill: string | null) {
  return fill ? { backgroundColor: `#${fill.slice(2)}` } : undefined;
}
