# PT Adis Dimension Footwear · Planning Actual Match (PAM)

[Lihat desain antarmuka](DESAIN-PAM.html) dan [panduan alur](PANDUAN-PAM.md).

Isi nama dan Nomor Induk Karyawan (NIK) melalui **Profil**. NIK disimpan sebagai teks. Buka **Scan > Tambah PO**, pilih satu atau beberapa file Excel/CSV, lalu klik **Impor PO**. File dapat ditambahkan dalam beberapa pilihan sebelum disimpan. Nomor PO diambil dari kolom **PO NO**. Pilih PO untuk melihat barang dan memindai melalui kamera atau **Input Manual**. Klik sel QR untuk membatasi pemindaian ke satu barcode. Ekspor Excel dan CSV mengikuti PO yang dipilih.

**Dashboard PO** mencatat setiap PO yang berhasil diimpor. Buka **PO sebelumnya** untuk melihat PO tutup atau arsip lama, lalu pilih **Aktifkan Kembali** pada PO yang ingin dibuka. Semua akun aktif yang disetujui dapat memulihkan PO dan menambah barcode lewat impor ulang. Admin dapat memilih **Hapus Permanen** untuk menghapus PO beserta barang dan riwayatnya. Pembersihan harian hanya berlaku untuk PO sebelumnya dan dimulai pada tanggal yang sama bulan berikutnya dari impor pertama (WIB). Jika tanggal itu tidak ada, berlaku hari terakhir bulan tersebut.

Gunakan kolom **NO, QR CODE, PO NO, PO ITEM, STYLE CODE, SIZE, QUANTITY**. Kolom **QTY** juga diterima. Jika file memuat kolom **Timestamp**, nilainya disimpan sebagai teks sebagaimana ditampilkan di file sumber. Header boleh berada di bawah judul atau baris kosong. Perbaiki QR kosong atau duplikat pada nomor baris yang dilaporkan sebelum mengimpor.

Kamera mendeteksi otomatis format 1D dan 2D yang umum, termasuk QR Code, Data Matrix, Aztec, PDF417, Code 128, Code 39, EAN, dan UPC. Masukkan nilai barcode sebagai teks pada kolom QR CODE untuk mempertahankan nol di depan. Gunakan Input Manual untuk mengetik atau menempel kode, atau menerima kode dari pemindai USB/Bluetooth.

Impor dari **Tambah PO** menambahkan barcode baru dan mempertahankan riwayat scan. Barcode dengan data yang sama dilewati. Jika barcode sudah terdaftar dengan PO atau data berbeda, unggahan ditolak untuk diperiksa. Sel QR putih untuk barang yang belum dipindai, hijau untuk scan pertama, dan kuning untuk double scan.

## Super Admin dan reset email

Di **Profil > Kelola akun**, buka akun yang sudah disetujui dan aktif. Pilih **Alihkan Super Admin saya** untuk menunjuk pengganti sekaligus mengubah akun Anda menjadi Admin. Pilih **Angkat jadi Super Admin** untuk menambah Super Admin. Hak ini dapat dicabut dari bagian **Super Admin aktif** selama minimal satu akun Super Admin tersisa. Perubahan hak akses mengakhiri sesi akun yang diubah.

Untuk mengaktifkan OTP di **Lupa kata sandi**, aktifkan [Gmail API](https://developers.google.com/workspace/gmail/api/auth/web-server) dan beri izin OAuth pengiriman saja (`https://www.googleapis.com/auth/gmail.send`) dengan akses offline pada akun Gmail pengirim. Atur `GMAIL_FROM`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, dan `GMAIL_REFRESH_TOKEN` pada environment server. Gunakan alamat akun Gmail pemberi izin untuk `GMAIL_FROM`. Gmail API menggunakan HTTPS dan dapat dipakai pada hosting yang membatasi SMTP. Terapkan migrasi Prisma sebelum menjalankan versi ini.

Kode OTP berlaku 10 menit, hanya dapat dipakai sekali, dan dibatasi lima percobaan. Reset yang berhasil mengakhiri sesi lama. Kode pemulihan dan permintaan bantuan Super Admin tetap tersedia.

## Deployment GitHub ke Vercel

1. Hubungkan repository GitHub privat ke proyek Next.js di Vercel dan pilih branch produksi.
2. Isi variabel Production di Vercel. Gunakan database terpisah jika mengaktifkan Preview.

| Variabel | Nilai |
| --- | --- |
| `DATABASE_URL` | URL PostgreSQL untuk aplikasi. Jika tersedia, gunakan endpoint pooler. |
| `DIRECT_URL` | URL PostgreSQL langsung untuk migrasi. |
| `AUTH_SECRET` | Rahasia acak untuk sesi Auth.js. |
| `AUTH_TRUST_HOST` | `true`. |
| `SUPER_ADMIN_EMAIL` | Email akun Super Admin pertama pada instalasi sendiri. |
| `SUPER_ADMIN_PASSWORD` | Kata sandi awal privat untuk super admin, minimal 8 karakter dan maksimal 72 byte. |

3. Deploy. Vercel menjalankan `npm run vercel-build`, yang membuat Prisma Client, menerapkan migrasi, menjalankan seed, dan membangun Next.js. Seed membuat akun awal dari pengaturan `SUPER_ADMIN_EMAIL` dan `SUPER_ADMIN_PASSWORD`.
4. Masuk melalui URL HTTPS produksi. Di **Kelola akun**, setujui pendaftaran tim atau tambahkan pengguna.
5. Pada pengiriman uji, impor CSV lalu Excel menggunakan akun petugas yang disetujui. Pindai QR terdaftar dua kali dan pastikan modal merah serta alarm muncul pada scan kedua. Lakukan uji pada HP dan komputer.

## Deployment gratis melalui Netlify

Hubungkan repository privat ke proyek Netlify Free. Konfigurasi `netlify.toml` menjalankan build Next.js, migrasi Prisma, dan seed. Hubungkan Netlify Database agar `NETLIFY_DB_URL` tersedia, atau isi `DATABASE_URL` dan `DIRECT_URL` untuk PostgreSQL eksternal. Isi `AUTH_SECRET` dan `SUPER_ADMIN_PASSWORD` di environment produksi sebelum deploy pertama. Sebagai alternatif, `SUPER_ADMIN_PASSWORD_HASH` menerima hash bcrypt dengan cost 12 sehingga kata sandi awal tidak perlu disimpan di hosting.

Bagikan URL HTTPS dari Netlify. Pengunjung bisa membuka halaman login dan daftar akun. Persetujuan super admin di **Kelola akun** memberi anggota akses impor dan scan hingga akun dinonaktifkan. Admin dapat menonaktifkan atau mengaktifkan kembali Scanner dan Supervisor. Super admin juga dapat mengelola status akun Admin. Netlify Free memakai kuota bulanan dan bisa menjeda aplikasi ketika kuota habis.

## Menjalankan lokal

Salin `.env.example` ke `.env`, lalu isi koneksi database lokal dan rahasia sesi.

```bash
npm ci
npx prisma migrate deploy
npx prisma db seed
npm run dev
```

Untuk mengaktifkan retensi harian pada instalasi sendiri, salin `deployment/po-retention.yml.example` ke `.github/workflows/po-retention.yml`. Set variabel GitHub `PAM_PRODUCTION_URL` ke URL instalasi sendiri. Simpan nilai acak `PO_RETENTION_SECRET` yang sama pada server dan sebagai secret GitHub Actions.
