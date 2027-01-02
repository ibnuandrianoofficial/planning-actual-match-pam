# Planning Actual Match (PAM)

Aplikasi PT Adis Dimension Footwear untuk mengelola data PO, memverifikasi barcode barang, dan menyimpan riwayat pengecekan.

## Flowchart penggunaan

```mermaid
flowchart TD
  A["Buka PAM"] --> B{"Sudah memiliki akun?"}
  B -- Belum --> C["Daftar dengan email dan NIK"]
  C --> D["Super Admin menyetujui akun"]
  D --> E["Masuk"]
  B -- Sudah --> E
  E --> F{"Lupa kata sandi?"}
  F -- Ya --> G["Minta OTP ke email terdaftar"]
  G --> H["Masukkan OTP dan kata sandi baru"]
  H --> E
  F -- Tidak --> I["Dashboard PO"]
  I --> J["Buka Scan dan pilih Tambah PO"]
  J --> K["Pilih file Excel atau CSV dan periksa ringkasan"]
  K --> L{"Data valid?"}
  L -- Tidak --> K
  L -- Ya --> M["Simpan PO di PostgreSQL"]
  M --> N["Pilih PO di Scan atau Dashboard"]
  I --> N
  N --> O["Lihat daftar barang dan riwayat PO"]
  O --> P["Pindai dengan kamera atau Input Manual"]
  P --> Q{"Barcode ada di PO yang dipilih?"}
  Q -- Tidak --> R["Tampilkan penolakan"]
  Q -- Ya --> S{"Sudah pernah dipindai?"}
  S -- Tidak --> T["Simpan scan, tambah progres, tandai hijau"]
  S -- Ya --> U["Catat scan ganda, tandai kuning, bunyikan peringatan"]
  R --> P
  T --> V{"Lanjut memindai?"}
  U --> V
  V -- Ya --> P
  V -- Tidak --> W["Ekspor Excel atau CSV dan tinjau riwayat"]
  O --> X["Admin dapat menghapus PO"]
  X --> Y["Daftar barang dan riwayat PO dihapus permanen"]
```

Di **Profil → Kelola akun**, Super Admin dapat mengalihkan haknya ke akun aktif yang sudah disetujui. Sistem menjaga minimal satu Super Admin aktif. Unggahan tambahan menambah barcode baru dan melewati duplikat yang identik. Anggota aktif bisa membuka satu PO lewat **Aktifkan Kembali**, dan admin bisa menghapusnya permanen. Retensi otomatis hanya berlaku untuk PO sebelumnya, pada tanggal yang sama bulan berikutnya dari impor pertama (WIB) atau hari terakhir bulan jika tanggal itu tidak ada.

Sejak pemisahan daftar per file, setiap nama file baru (termasuk ekstensi) punya daftar dan progres scan sendiri. `PO1.xlsx` dan `PO2.xlsx` tetap terpisah meskipun nomor PO dan barcode isinya sama. Unggah ulang dengan nama persis sama untuk menambah barcode pada daftar file itu. Barcode yang identik dilewati. Jika satu file memuat beberapa PO, nomor PO tampil sebagai pembeda. Daftar hasil impor sebelum pemisahan tetap tersimpan beserta riwayatnya.

PO baru pindah ke **PO sebelumnya** pukul 00.00 WIB pada awal hari berikutnya. Klik PO langsung atau pilih tanggal impor untuk menyaring daftar. **Aktifkan Kembali** membuka PO hingga pukul 00.00 WIB berikutnya, termasuk riwayat yang sudah ada. Daftar lama yang sudah aktif sebelum penerapan dan berasal dari tanggal terdahulu tidak dipindahkan secara massal.

## Teknologi

| Bagian | Teknologi |
| --- | --- |
| Bahasa dan runtime | TypeScript, SQL, Node.js |
| Antarmuka dan server | Next.js 15 App Router, React 19, Tailwind CSS |
| Database | PostgreSQL, Prisma ORM dan migrasi SQL |
| Login dan pemulihan | Auth.js, bcrypt, Gmail API untuk OTP |
| Barcode | ZXing WebAssembly, kamera browser, dan input manual |
| Excel / CSV | SheetJS untuk impor/CSV, ExcelJS untuk ekspor XLSX |
| Kode dan deployment | GitHub, Railway, PostgreSQL di Neon |

## Isi paket dan cara menjalankan

- `app/`, `components/`, `lib/`, `types/`, dan `public/` berisi kode dan aset aplikasi.
- `prisma/schema.prisma` mendefinisikan tabel dan relasi. `prisma/migrations/` berisi SQL untuk membuat serta memperbarui database. `prisma/seed.ts` menyiapkan akun awal jika variabelnya tersedia.
- `.env.example` mencantumkan nama variabel konfigurasi. Isi `DATABASE_URL`, `DIRECT_URL`, dan `AUTH_SECRET` sesuai lingkungan. Untuk database baru, set `SUPER_ADMIN_EMAIL` dan `SUPER_ADMIN_PASSWORD` secara privat sebelum seed.
- Saat menjalankan secara lokal, salin `.env.example` menjadi `.env`, lalu jalankan:

```bash
npm ci
npx prisma migrate deploy
npx prisma db seed
npm run dev
```

Paket kode tidak menyertakan data operasional, kata sandi, token, atau koneksi database produksi.

## Publikasi

- Aplikasi · [Railway](https://adf.up.railway.app/)
- Kode · [Repositori publik GitHub](https://github.com/ibnuandrianoofficial/planning-actual-match-pam)
- Portofolio · [ibnuandriano.com](https://ibnuandriano.com/warehouse-scanner.html) dan [ibnuandriano.my.id](https://ibnuandriano.my.id/warehouse-scanner.html)
