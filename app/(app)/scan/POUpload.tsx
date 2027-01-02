"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { FilePlus2, Plus } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { beginPOUpload } from "@/lib/actions";
import { PO_WORKSPACE_ID } from "@/lib/po-workspace";
import { uploadManifestRows } from "@/lib/upload-manifest";
import type { ManifestRow } from "@/lib/manifest";

type SelectedFile = { id: number; name: string; rows: ManifestRow[]; error?: string };

export default function POUpload() {
  const router = useRouter();
  const running = useRef(false);
  const nextId = useRef(0);
  const [files, setFiles] = useState<SelectedFile[]>([]);
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const total = files.reduce((count, file) => count + file.rows.length, 0);
  const poNumbers = new Set(files.flatMap((file) => file.rows.map((row) => row.poNo)));

  async function inspect(selection: File[]) {
    if (!selection.length || running.current) return;
    running.current = true;
    setError("");
    setNotice("");
    setProgress("Membaca file…");
    try {
      const { readManifest } = await import("@/lib/manifest");
      const selected: SelectedFile[] = [];
      for (const file of selection) {
        const id = nextId.current++;
        try {
          const rows = readManifest(new Uint8Array(await file.arrayBuffer()), file.name);
          const missing = rows.find((row) => !row.poNo);
          if (missing) throw new Error(`Isi PO NO untuk barcode ${missing.qrCode}.`);
          selected.push({ id, name: file.name, rows });
        } catch (cause) {
          selected.push({ id, name: file.name, rows: [], error: cause instanceof Error ? cause.message : "File tidak dapat dibaca." });
        }
      }
      setFiles((previous) => [...previous, ...selected]);
    } catch {
      setError("Pembaca file gagal dimuat. Muat ulang halaman lalu coba kembali.");
    } finally {
      running.current = false;
      setProgress("");
    }
  }

  async function save() {
    if (!total || running.current || files.some((file) => file.error)) return;
    running.current = true;
    setError("");
    setNotice("");
    setProgress("Menyiapkan impor…");
    try {
      const uploadId = await beginPOUpload();
      const rows = files.flatMap((file) => file.rows.map((row) => ({ ...row, sourceFileName: file.name })));
      const result = await uploadManifestRows(uploadId, rows, setProgress);
      if (!result) throw new Error("Impor belum selesai. Coba lagi.");
      if (!result.ok) {
        if (result.reason === "archived-po") throw new Error(`PO ${result.poNo} sudah dihapus dan masih memiliki data tersimpan. Hubungi admin untuk meninjau PO tersebut.`);
        throw new Error(`Barcode ${result.barcode ?? ""} memiliki data atau nomor PO yang berbeda. Periksa file dan daftar yang sudah tersimpan.`);
      }
      setFiles([]);
      setNotice(result.count || result.updated
        ? [
          result.count ? `${result.count.toLocaleString("id-ID")} barcode baru ditambahkan.` : "",
          result.updated ? `Timestamp tersimpan untuk ${result.updated.toLocaleString("id-ID")} barcode.` : "",
        ].filter(Boolean).join(" ")
        : "Semua barcode dalam file sudah terdaftar.");
      router.replace(`/scan?${new URLSearchParams({ shipment: PO_WORKSPACE_ID, po: rows[0].poNo })}`, { scroll: false });
      router.refresh();
    } catch (cause) {
      setError(cause instanceof Error && !("digest" in cause) ? cause.message : "Impor gagal. Periksa koneksi lalu coba lagi.");
    } finally {
      running.current = false;
      setProgress("");
    }
  }

  return (
    <Card className="p-4 sm:p-5">
      <details>
        <summary className="flex min-h-10 cursor-pointer list-none items-center gap-3 text-sm font-semibold text-navy [&::-webkit-details-marker]:hidden">
          <span className="rounded-lg bg-orange-50 p-2 text-orange-700"><Plus size={18} aria-hidden="true" /></span>
          Tambah PO
        </summary>
        <div className="mt-4 space-y-3">
          <label className="relative flex cursor-pointer items-center gap-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm font-medium text-navy hover:border-orange-600">
            <FilePlus2 size={20} aria-hidden="true" /> Pilih file Excel atau CSV
            <input type="file" multiple accept=".xlsx,.csv" aria-label="File PO Excel atau CSV" disabled={!!progress} className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              onChange={(event) => {
                const selection = Array.from(event.currentTarget.files ?? []);
                event.currentTarget.value = "";
                void inspect(selection);
              }} />
          </label>
          <div className="flex flex-wrap gap-4 text-xs font-medium text-navy-600">
            <a href="/template-daftar-barang.xlsx" download className="underline">Template Excel</a>
            <a href="/template-daftar-barang.csv" download className="underline">Template CSV</a>
          </div>
          {files.length > 0 && <>
            <p className="text-sm text-slate-700">{files.length} file · {poNumbers.size} PO · {total.toLocaleString("id-ID")} baris barcode</p>
            <ul className="max-h-64 divide-y divide-slate-200 overflow-auto rounded-lg border border-slate-200">
              {files.map((file) => <li key={file.id} className="flex items-start justify-between gap-3 p-3 text-sm">
                <div className="min-w-0"><p className="break-all font-medium">{file.name}</p>
                  {file.error ? <p className="max-h-32 overflow-auto whitespace-pre-line break-words text-xs text-red-700">{file.error}</p> : <p className="text-xs text-slate-600">{file.rows.length} baris</p>}
                </div>
                <button type="button" disabled={!!progress} onClick={() => setFiles((previous) => previous.filter((selected) => selected.id !== file.id))}
                  aria-label={`Hapus ${file.name}`} className="shrink-0 px-2 py-1 text-xs text-slate-600 hover:underline">Hapus</button>
              </li>)}
            </ul>
            <Button type="button" disabled={!total || !!progress || files.some((file) => file.error)} onClick={() => void save()}>Impor PO</Button>
          </>}
          {progress && <p role="status" className="text-sm text-slate-600">{progress}</p>}
          {error && <p role="alert" className="break-words text-sm text-red-700">{error}</p>}
        </div>
      </details>
      {notice && <p role="status" className="mt-3 text-sm text-emerald-800">{notice}</p>}
    </Card>
  );
}
