# PRD — KM-System (`bengkel-erp`)

## 1. Ringkasan Produk
**KM-System** adalah sistem ERP berbasis web mobile-first (PWA) untuk **bengkel perbaikan spidometer mobil multi-cabang**. Sistem ini berfokus pada monitoring pekerjaan lapangan/bengkel, pelacakan lokasi karyawan real-time, pencatatan pemasukan & pengeluaran otomatis, serta tutup buku bulanan.

---

## 2. Aktor & Hierarki Role
1. **Super Admin (`super-admin`)**:
   - Role tertinggi dengan akses penuh ke seluruh sistem dan seluruh cabang.
   - Mengatur CMS (konfigurasi dinamis, `base_price`, opsi dropdown, aturan sistem), Cabang, Role, Permission, dan memantau Audit Log.
2. **Owner (`owner`)**:
   - Memantau operasional, performa karyawan, dan arus kas cabang.
   - Mengubah status pembayaran Work Order (`NA`, `HUTANG`, `LUNAS`) dan mencatat pengeluaran cabang.
   - Melihat laporan profit, chart visualisasi data, dan arsip tutup buku bulanan.
3. **Karyawan (`karyawan`)**:
   - Melakukan **Check-in**, **Pause**, dan **Check-out** (terhubung dengan tracking lokasi real-time).
   - Menerima atau menolak tugas yang di-assign, serta **submit pekerjaan sendiri** tanpa harus di-assign terlebih dahulu.
   - Melihat riwayat pekerjaan sendiri (dan riwayat rekan lain jika memiliki permission).

> **Catatan RBAC**: Role dan permission bersifat sangat dinamis (`role_permissions ∪ user_permissions`), kecuali `super-admin` yang memiliki akses penuh.

---

## 3. Fitur Utama & Alur Bisnis

### 3.1 Autentikasi & Keamanan
- Login menggunakan `username` / nomor HP + `password` + opsi `rememberMe`.
- `accessToken` (JWT 15 menit) disimpan di memory (RAM via Zustand).
- `refreshToken` (1 hari / 30 hari jika `rememberMe`) disimpan di `HttpOnly` cookie dengan sliding expiration saat ada aktivitas.

### 3.2 Absensi & Tracking Lokasi Real-time
- **Check-in**: karyawan mulai bertugas → tracking lokasi real-time menyala.
- **Pause**: karyawan jeda istirahat → tracking lokasi dijeda.
- **Check-out**: karyawan selesai bertugas → tracking lokasi mati.
- Owner/Admin dapat memantau lokasi & rute karyawan secara real-time (sesuai permission).

### 3.3 Work Order (Perbaikan Spidometer Mobil)
- Mencatat data **Customer** (`clients`: nama, nama showroom, nomor HP, alamat — bisa dibuat langsung inline dari form WO) dan **Kendaraan** (`plateNumber`, `vehicleInfo`, `description` kerusakan).
- **Dua cara pembuatan WO** (dipilih lewat switch "Untuk diri sendiri (laporan langsung)" — hanya tampil bagi pemilik `wo.assign`):
  1. **Assign ke karyawan lain**: WO dibuat dengan `workStatus: PENDING`; karyawan penerima dapat **Terima (`DOING`)** atau **Tolak (`REJECTED`, alasan wajib)**. Form assign menampilkan dropdown karyawan milik cabang terpilih (endpoint `GET /api/branches/:id/members`, gated `wo.assign`).
  2. **Laporan langsung (self-report)**: langsung `DONE` saat dibuat, wajib menyertakan **foto after** (divalidasi client & server).
- **Harga**: default diambil dari `base_price` CMS (dapat override per cabang); tersimpan sebagai snapshot angka di WO. Tanpa permission `wo.view_price`, field harga disembunyikan total dan server mengisi `base_price`; edit harga hanya dengan `wo.edit_price`.
- **Status pembayaran** (`NA | HUTANG | LUNAS`): input disembunyikan dari user tanpa permission `wo.status_hutang`/`wo.status_lunas` (server tetap men-gate). WO berstatus `DONE` tidak dapat diubah `workStatus`-nya lagi.
- **Foto before/after**: before direkomendasikan, after wajib (untuk self-report). Kompresi di client (canvas, JPEG max 1280px q0.8), diupload multipart ke `StorageProvider` (R2 di produksi, blob D1 `storage_blobs` di dev), disajikan via `GET /api/files/*` yang terproteksi token (render pakai blob URL, bukan `<img src>` langsung).
- **Dual State**:
  - `workStatus`: `PENDING | ASSIGNED | DOING | REJECTED | DONE`
  - `paymentStatus`: `NA | HUTANG | LUNAS`
- **UI `/work-orders`**: search (nomor polisi/kendaraan) + tombol filter membuka bottom sheet filter (rentang waktu, cabang, karyawan, status pembayaran) dengan badge jumlah filter aktif; tombol "Tambah pekerjaan" full-width di antara search dan list; klik item WO membuka **bottom sheet detail read-only** (badge, harga, info, deskripsi, foto) dengan tombol edit di kanan judul yang **menumpuk** di atas detail (pola nested drawer).

### 3.4 Keuangan, Pemasukan Otomatis & Pengeluaran
- **Pemasukan Otomatis**: saat Owner/Admin mengubah `paymentStatus` Work Order menjadi `LUNAS`, sistem otomatis mencatat transaksi `INCOME` ke tabel `expenses` (`workOrderId` terisi).
- **Pemasukan Non-WO & Pengeluaran**: Owner dapat mencatat pengeluaran operasional (`EXPENSE`) maupun pemasukan di luar WO (`INCOME`, `workOrderId = null`).
- **Perhitungan Profit**: `netProfit = totalIncome - totalExpense`.

### 3.5 Visualisasi Data (Chart)
- Dashboard menampilkan chart interaktif yang mudah dipahami (pemasukan vs pengeluaran, tren pekerjaan, performa karyawan).

### 3.6 Tutup Buku Bulanan (Monthly Closing)
- Setiap akhir bulan dilakukan **Tutup Buku** (rekap total pekerjaan, pemasukan, pengeluaran, dan profit bulan tersebut).
- Awal bulan baru dimulai lagi dari `0` (periode aktif baru).
- Seluruh hasil rekapan bulan-bulan sebelumnya tetap tersimpan permanen dan dapat dilihat kembali kapan saja.

### 3.7 CMS & Kontrol Sistem (Super Admin)
- **CMS (`setting_keys` & `setting_values`)**: seluruh konfigurasi dinamis (`base_price`, kategori kerusakan, interval tracking, dll) diatur dari CMS tanpa ubah source code.
- **Manajemen Cabang, User, Role, Permission**: CRUD lengkap dengan isolasi data per cabang (`user_branches`).
- **Audit Log**: mencatat seluruh aktivitas mutasi di backend secara permanen, dapat difilter berdasarkan rentang tanggal.

---

## 4. Arsitektur Teknis
- **Monorepo**: `pnpm` workspaces (`apps/api`, `apps/web`, `packages/shared`).
- **Backend (`apps/api`)**: Cloudflare Workers, Hono, Drizzle ORM (D1 SQLite), Zod, `jose`, `bcryptjs`, Vitest (>95% coverage), cursor-based pagination.
- **Frontend (`apps/web`)**: React 19, Vite PWA, Tailwind CSS v4, shadcn/ui (`Plus Jakarta Sans`), Zustand, Axios, TanStack Query (`useInfiniteQuery`), React Hook Form + Zod.
- **Referensi Desain**: folder `designs/` digunakan sebagai referensi visual.
