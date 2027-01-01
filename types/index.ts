export type ScanResult =
  | { ok: true; barcode: string; count: number }
  | { ok: false; kind: "double"; barcode: string; by: string; at: string }
  | { ok: false; kind: "unlisted"; barcode: string; containerNumber: string }
  | { ok: false; kind: "error"; message: string };
