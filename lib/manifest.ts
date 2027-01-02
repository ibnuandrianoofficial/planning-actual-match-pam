import * as XLSX from "xlsx";
import { z } from "zod";

export const manifestColumns = ["NO", "QR CODE", "PO NO", "PO ITEM", "STYLE CODE", "SIZE", "QUANTITY"];
export const sourceTimestampColumn = "Timestamp";
export const manifestSourceColumns = (hasTimestamp: boolean) =>
  hasTimestamp ? [...manifestColumns, sourceTimestampColumn] : manifestColumns;
export const manifestStatusColumns = ["Status scan", "Pengulangan"];
const poCollator = new Intl.Collator("id", { numeric: true });
export function compareManifestPO(a: string, b: string) {
  return Number(!a) - Number(!b) || poCollator.compare(a, b) || a.localeCompare(b, "id");
}
const csvTextPrefix = /^(?:\s*[=+\-@]|[\t\r\n]|')/;
export function protectManifestCsv(value: string | number) {
  return typeof value === "string" && csvTextPrefix.test(value) ? "'" + value : value;
}
const normalize = (name: string) => name.toLowerCase().replace(/[\s_]/g, "");
const aliases: ReadonlyMap<string, string> = new Map([
  ["barcode", "qrcode"],
  ["qty", "quantity"],
  ["qtyonqrcode", "quantity"],
]);
const integer = z.string().regex(/^\d+$/).transform(Number).pipe(z.number().int().max(2147483647));
const textField = z.string().max(1024);
const rowSchema = z.object({
  no: integer, qrCode: z.string().min(1).max(128), poNo: textField,
  poItem: textField, styleCode: textField, size: textField, qty: integer,
  sourceTimestamp: textField.nullish(),
});
const storedInteger = z.number().int().min(0).max(2147483647);
export const manifestItemSchema = rowSchema.extend({ no: storedInteger, qty: storedInteger });
export type ManifestRow = z.infer<typeof manifestItemSchema>;
export const manifestFileName = z.string().min(1).max(255)
  .refine((name) => !/[\\/\u0000-\u001f\u007f]/u.test(name) && /\.(xlsx|csv)$/i.test(name));
export const manifestUploadRowSchema = manifestItemSchema.extend({ sourceFileName: manifestFileName.optional() });
export type ManifestUploadRow = z.infer<typeof manifestUploadRowSchema>;
export function manifestValues(item: ManifestRow, hasTimestamp = false) {
  const values = [item.no, item.qrCode, item.poNo, item.poItem, item.styleCode, item.size, item.qty];
  if (hasTimestamp) values.push(item.sourceTimestamp ?? "");
  return values;
}

export function readManifest(bytes: Uint8Array, filename: string) {
  const csv = /\.csv$/i.test(filename);
  if (!csv && !/\.xlsx$/i.test(filename)) throw new Error("Gunakan file .xlsx atau .csv");
  if (csv ? bytes.includes(0) : bytes.length < 4 || ![80, 75, 3, 4].every((byte, index) => bytes[index] === byte))
    throw new Error("Isi file tidak sesuai dengan format yang dipilih");

  let sheet: XLSX.WorkSheet;
  try {
    const book = XLSX.read(csv ? new TextDecoder("utf-8").decode(bytes) : bytes, {
      type: csv ? "string" : "array", raw: true, sheets: 0,
    });
    sheet = book.Sheets[book.SheetNames[0]];
  } catch { throw new Error("File tidak dapat dibaca. Gunakan .xlsx atau .csv"); }
  if (!sheet?.["!ref"]) throw new Error("Daftar barang kosong");
  const range = XLSX.utils.decode_range(sheet["!ref"]);
  const cell = (row: number, col: number) =>
    XLSX.utils.format_cell(sheet[XLSX.utils.encode_cell({ r: row, c: col })]);
  const required = manifestColumns.map(normalize);
  let headers = new Map<string, number>();
  let headerRow = range.s.r;
  while (headerRow <= range.e.r) {
    headers = new Map();
    for (let c = range.s.c; c <= Math.min(range.e.c, 16383); c++) {
      const key = normalize(cell(headerRow, c));
      if (key) headers.set(aliases.get(key) ?? key, c);
    }
    if (required.every((key) => headers.has(key))) break;
    headerRow++;
  }
  if (headerRow > range.e.r) {
    throw new Error(`Header tidak ditemukan. Gunakan kolom ${manifestColumns.join(", ")}. Kolom QUANTITY juga dapat bernama QTY atau Qty On QR Code.`);
  }
  const exportedCsv = csv && manifestStatusColumns.every((label) => headers.has(normalize(label)));
  const indices = required.map((key) => headers.get(key)!);
  const timestampIndex = headers.get(normalize(sourceTimestampColumn));
  const seen = new Map<string, number>();
  const issues: string[] = [];
  const items: ManifestRow[] = [];
  for (let r = headerRow + 1; r <= range.e.r; r++) {
    const readText = (c: number) => {
      const value = cell(r, c);
      return (exportedCsv && value.startsWith("'") && csvTextPrefix.test(value.slice(1)) ? value.slice(1) : value).trim();
    };
    const values = indices.map(readText);
    if (values.every((value) => !value)) continue;
    const [no, qrCode, poNo, poItem, styleCode, size, qty] = values;
    if (!qrCode) {
      issues.push(`Baris ${r + 1}: QR CODE kosong.`);
      continue;
    }
    const previous = seen.get(qrCode);
    if (previous !== undefined) {
      issues.push(`Baris ${r + 1}: QR CODE duplikat dengan baris ${previous}.`);
      continue;
    }
    seen.set(qrCode, r + 1);
    const sourceTimestamp = timestampIndex === undefined ? null : readText(timestampIndex);
    const parsed = rowSchema.safeParse({ no, qrCode, poNo, poItem, styleCode, size, qty, sourceTimestamp });
    if (!parsed.success) {
      const field = parsed.error.issues[0].path[0];
      const reason = field === "no" || field === "qty"
        ? `${field} harus berupa bilangan bulat 0–2147483647`
        : `${field} maksimal ${field === "qrCode" ? 128 : 1024} karakter`;
      issues.push(`Baris ${r + 1}: ${reason}.`);
      continue;
    }
    items.push(parsed.data);
  }
  if (issues.length) throw new Error(issues.join("\n"));
  if (!items.length) throw new Error("Tidak ada baris dengan QR CODE");
  return items;
}
