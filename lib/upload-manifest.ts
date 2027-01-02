import { finishManifestUpload, saveManifestChunk } from "@/lib/actions";
import type { ManifestUploadRow } from "@/lib/manifest";

export async function uploadManifestRows(uploadId: string, rows: ManifestUploadRow[], progress: (message: string) => void) {
  const encoder = new TextEncoder();
  let position = 0;
  let sent = 0;
  let chunk: ManifestUploadRow[] = [];
  let bytes = 0;
  async function send() {
    if (!(await saveManifestChunk(uploadId, position, chunk))) throw new Error("Bagian data gagal diunggah.");
    sent += chunk.length;
    progress(`Mengunggah ${sent} dari ${rows.length} barang…`);
    position++;
    chunk = [];
    bytes = 0;
  }
  for (const row of rows) {
    const size = encoder.encode(JSON.stringify(row)).length;
    if (chunk.length >= 500 || bytes + size > 750_000) await send();
    chunk.push(row);
    bytes += size;
  }
  if (chunk.length) await send();
  progress("Menyimpan daftar barang…");
  return finishManifestUpload(uploadId, position);
}
