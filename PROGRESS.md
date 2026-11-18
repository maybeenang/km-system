# PROGRESS.md — bengkel-erp

Ringkasan progres pengembangan untuk handoff antar session.

Status: modul pekerjaan, piutang, keuangan, tutup buku, autentikasi, dan pengaturan utama sudah tersedia. Pekerjaan terkini menyempurnakan filter dan ringkasan Keuangan serta riwayat transaksi pada detail buku tertutup.

Commit fitur terkini: `feat: refine finance periods and closing history`.

Penyempurnaan visual web mengikuti referensi FigCraft v3: palet Kuning Kilat, tipografi Barlow Semi Condensed untuk judul dan angka, status badge, kartu, navigasi, form, dan bottom sheet. `Badge`, `BottomSheetForm`, dan `BottomSheetSubmit` menjadi komponen bersama; alur dan akses tetap mengikuti implementasi yang ada.
Verifikasi terakhir: typecheck API, web, dan shared (`tsc --noEmit`) lulus; Hono CLI mengonfirmasi registrasi endpoint transaksi buku tertutup. Pengujian integrasi piutang per client pernah lulus. Perubahan Keuangan dan endpoint riwayat buku terbaru belum diuji langsung melalui API atau browser; tidak menjalankan build atau dev server.

## 1. Setup & Rules

- `AGENTS.md`: aturan komunikasi, arsitektur monorepo (`apps/api`, `apps/web`, `packages/shared`), konvensi Hono, Drizzle, dan Zod.
- `.agents/skills/hono`: skill Hono terpasang lokal untuk project ini.

## 2. Database (`apps/api/src/db/`)

Schema di `apps/api/src/db/schema.ts` sudah di-refine dan di-migrate ke D1 lokal (terakhir `0007_parallel_silverclaw.sql`):

- `branches`: `id`, `name`, `createdAt`
- `clients`: `id`, `name`, `showroomName` (nullable), `phone`, `address`, `createdAt`
- `roles`: `super-admin`, `owner`, `karyawan`
- `permissions` & `role_permissions`: RBAC berbasis role — tambahan `wo-assign` (id 11), `wo-view_price` (id 12)
- **Format identifier akses**: nama role dan slug permission hanya `a-z`, `0-9`, `-`, `_`; API/form memakai schema bersama, D1 memakai trigger insert/update. Slug permission memakai `-` sebagai pemisah modul (contoh `wo-create`, `wo-view_price`). Migrasi menormalkan data lama tanpa mengganti ID/grant; duplikat `Owner`/`owner` dipertahankan sebagai `owner`/`owner-legacy`. D1 lokal telah di-reset dan di-seed ulang (3 role, 12 permission).
- `user_permissions`: direct permission per user (additive terhadap `role_permissions`)
- `users`: tambah kolom `phone` (nullable)
- `user_branches`: mapping user ke cabang
- `work_orders`: `assignedTo`, `closingId`, `paymentStatus` (`NA | HUTANG | LUNAS`), `workStatus` (`PENDING | ASSIGNED | DOING | REJECTED | DONE`, default `PENDING`), `rejectReason`, `totalAmount` snapshot angka, `completedAt` waktu pertama ditandai selesai (migrasi mengisi data lama dari audit log jika tersedia)
- `work_order_photos`: foto before/after WO (`type`, `storageKey`, `mimeType`) — migrasi `0003`
- `storage_blobs`: fallback blob storage D1 untuk dev — migrasi `0003`
- `expenses`: `type` (`INCOME | EXPENSE`), `workOrderId`, `closingId`, kategori, tanggal transaksi opsional, dan kunci foto struk opsional
- `setting_keys` & `setting_values`: CMS settings (`isSystem`, `isLocked`, global + override per `branchId`, termasuk `base_price` per cabang)
- `monthly_closings`: arsip tutup buku bulanan per cabang
- `attendances` & `location_logs`: absensi (`CHECKED_IN | PAUSED | CHECKED_OUT`) & tracking GPS real-time
- `audit_logs`: log aktivitas permanen

Seed (`apps/api/src/db/seed.sql`, idempotent `INSERT OR IGNORE`):

- Default branch: `Cabang Pusat` (`id: 1`)
- Default client: `Pelanggan Umum` (`id: 1`)
- Default user: `username: "superadmin"`, `password: "password123"` (role `super-admin`, branch `1`)
- System setting keys (`is_system = 1`): `base_price` (+ override per cabang), `company_name`, `tracking_interval_minutes`, `damage_types`, `expense_categories`
- Mapping permission baru (`wo-assign`, `wo-view_price`) ke role

Seed demo lokal (`apps/api/src/db/seed-demo.sql`, jalankan sesudah seed dasar dengan `pnpm db:seed-demo:local`):

- Data relatif 90 hari terakhir: 2 cabang tambahan, 12 client, 6 karyawan demo, 90 pekerjaan dengan variasi status kerja dan pembayaran, 93 transaksi kas (48 pemasukan WO lunas, 45 pengeluaran), 74 absensi, 74 log lokasi, dan 213 audit log.
- Akun demo `demo_rizky`, `demo_maya`, `demo_dimas`, `demo_nadia`, `demo_bayu`, `demo_ayu` memakai password lokal `password123`.
- Menggunakan ID tetap dan `INSERT OR IGNORE`; dijalankan ulang tanpa menambah duplikat. Data pernah diterapkan dan diverifikasi pada D1 lokal. Seed tidak mengisi tutup buku historis; implementasi tutup buku kini memilih data berdasarkan bulan Jakarta.

## 3. REST API (`apps/api/src/`)

- `apps/api/src/types/env.ts`: `AppEnv`, `Bindings`, `Variables`, `JwtUserPayload`

- `apps/api/src/middlewares/auth.ts`:
  - `authMiddleware`: verifikasi `Authorization: Bearer <token>` via `jose`
  - `requirePermission(slug)`: cek permission dari `c.get("user").permissions`
- `apps/api/src/routes/auth.ts`:
  - `POST /api/auth/login`: validasi Zod, cek akun aktif dan `bcryptjs`, gabung permission role/direct dan cabang, lalu terbitkan access token serta refresh token dalam cookie HttpOnly.
  - `POST /api/auth/refresh` memperbarui sesi dan `POST /api/auth/logout` menghapus cookie refresh.
  - `GET /api/auth/me`: protected, return `user` dari JWT
- `apps/api/src/routes/branches.ts`: `GET/POST/PATCH/DELETE /api/branches` (scoped ke `user.branchIds` kecuali punya `branch-view_all`)
- `apps/api/src/routes/clients.ts`: `GET/POST/PATCH/DELETE /api/clients` (support `?q=` search)
- `apps/api/src/routes/rbac.ts`: `GET /api/rbac/roles`, `GET /api/rbac/permissions`, `PUT /api/rbac/roles/:id/permissions`
- `apps/api/src/routes/users.ts`: `GET/POST/PATCH /api/users` (assign `roleId`, `branchIds`, `permissionIds` direct)
- `apps/api/src/routes/settings.ts`: `GET /api/settings`, `GET /api/settings/:key`, `POST /api/settings/keys`, `PUT /api/settings/values` (global + override `branchId`, auto-parse `json`/`boolean`/`number`), `GET /api/settings/overrides` (daftar override per cabang untuk badge CMS), `DELETE /api/settings/keys/:key` (hapus key non-sistem), `DELETE /api/settings/values/:key/:branchId` (hapus override cabang)
- `apps/api/src/routes/work-orders.ts`: `GET/POST/PATCH/DELETE /api/work-orders` (auto-sync `INCOME` ke `expenses` saat `LUNAS`, audit log) + multipart POST (foto), `POST /:id/accept`, `POST /:id/reject` (alasan wajib), `GET /:id/photos`; filter list `branchId`, `workStatus`, `paymentStatus`, `assignedTo`, `startDate`/`endDate`, `q`; `plateNumber` opsional (assign flow boleh kosong)
- `POST /api/work-orders/:id/reassign`: permission `wo-assign`, hanya WO ditolak dan belum tutup buku dalam cakupan cabang; penerima harus karyawan aktif lain di cabang yang sama. Status kembali `PENDING`, alasan lama disimpan di audit log, dan data pekerjaan lainnya dipertahankan.
- `apps/api/src/routes/files.ts`: `GET /api/files/*` — menyajikan foto dari `StorageProvider` (auth-protected, Bearer wajib)
- `apps/api/src/routes/branches.ts`: `GET /branches/:id/members` (gated `wo-assign`) untuk dropdown assign/filter karyawan
- `apps/api/src/lib/storage.ts`: interface `StorageProvider` — R2 (`PHOTOS_BUCKET`) di produksi, D1 blob (`storage_blobs`) di dev
- `apps/api/src/routes/expenses.ts`: `GET/POST /api/expenses`, `GET /api/expenses/profit` dengan filter tanggal Jakarta dan cakupan cabang, serta `POST /:id/receipt` untuk struk (audit log). Daftar transaksi menyertakan nama client, showroom, plat, dan kendaraan dari pekerjaan terkait.
- `apps/api/src/routes/attendances.ts`: `GET /api/attendances/me`, `POST /api/attendances/check-in|pause|check-out`
- `apps/api/src/routes/locations.ts`: `POST /api/locations`, `GET /api/locations`
- `apps/api/src/routes/closings.ts`: daftar, preview, dan tutup buku bulanan; hanya bulan kalender Jakarta yang sudah selesai, snapshot dengan batch D1 atomik dan validasi ringkasan serta cakupan cabang.
- **Detail rekapan bulanan**: `GET /api/closings/:id` menerapkan permission laporan dan cakupan cabang, mengembalikan ringkasan arsip, nama cabang, serta rincian kategori pengeluaran tertutup. Halaman `/closings/:id` dapat dibuka dari riwayat atau URL langsung; status pembayaran historis tidak tersedia di snapshot.
- **Riwayat transaksi buku tertutup**: `GET /api/closings/:id/transactions` memakai permission laporan, cakupan cabang, dan pagination berdasarkan tanggal transaksi, waktu pencatatan, serta ID, dengan urutan terbaru terlebih dahulu. Hanya pemasukan dan pengeluaran yang memiliki `closingId` buku tersebut yang ditampilkan pada detail; pelunasan setelah tutup buku tercatat pada periode pelunasan. Rincian client/kendaraan dibaca dari data terkait saat ini.
- **Detail pekerjaan dari keuangan**: tombol Ubah harga tersedia sesuai permission dan aturan tutup buku; form khusus hanya mengubah harga dan foto yang tidak tersedia tidak ditampilkan.
- **Piutang**: pekerjaan selesai dengan status pembayaran `HUTANG` atau `NA` masuk daftar (`GET /api/work-orders?receivable=true`) dan ringkasan (`GET /api/work-orders/receivables/summary`); pelunasan satuan maupun massal mencatat pemasukan pada tanggal pembayaran, termasuk pekerjaan yang sudah ditutup, dengan permission dan cakupan cabang.
- **API piutang per client**: `GET /api/work-orders/receivables` mengelompokkan pekerjaan selesai berdasarkan client; `limit` menghitung pekerjaan dan cursor `clientId:workOrderId` melanjutkan kelompok yang terpotong. Jumlah dan total per client mencakup seluruh piutang dalam cakupan cabang, dan total disembunyikan tanpa izin harga.
- **Feed keuangan**: `GET /api/expenses/feed` menggabungkan transaksi kas dengan pekerjaan selesai berstatus Hutang/N/A secara kronologis, dengan filter cabang/tanggal dan cursor gabungan. Hutang/N/A hanya muncul pada filter Semua, tidak dihitung dalam kas, dan nominalnya mengikuti izin harga; tanggal pekerjaan memakai waktu selesai atau waktu pembuatan jika tidak tersedia.
- **Verifikasi piutang per client**: pengujian integrasi menggunakan SQLite sementara mencakup pagination 7–7–16, penggabungan halaman di web, perubahan status, cakupan cabang, izin harga, dan validasi cursor; typecheck API dan web lulus. Pemeriksaan visual browser belum dilakukan.
- **Detail pekerjaan dari Keuangan**: transaksi pemasukan terkait pekerjaan dan piutang membuka halaman `/work-orders/:id`; data dimuat melalui `GET /api/work-orders/:id` dengan cakupan cabang dan izin harga yang sama seperti daftar. Detail dari daftar pekerjaan tetap menggunakan bottom sheet.
- `apps/api/src/services/*`: seluruh business logic backend dipisahkan dari `routes/` ke `services/` (work-order service: self-report DONE + wajib foto after, assign→PENDING, accept/reject, gating harga `wo-view_price`, gating payment status)
- `apps/api/src/lib/audit.ts`: helper `logAudit` ke `audit_logs`
- `apps/api/src/index.ts`: mount semua route di atas
- `apps/api/api.http`: file REST Client untuk test semua endpoint
- Pengujian API sebelumnya tercatat **29 passed**; jumlah tersebut bukan hasil pengujian ulang untuk perubahan terkini.

## 4. Frontend (`apps/web/`)

- **Auth & API**: `axios` (`apps/web/src/lib/api.ts`) dengan `withCredentials: true`, `accessToken` di RAM via Zustand (`apps/web/src/stores/auth-store.ts`), `refreshToken` di `HttpOnly` cookie, auto-refresh on `401`.
- **UI System**: shadcn/ui (`button`, `input`, `label`, `field`, `drawer`, `native-select`, `alert`, `tabs`, `switch`, `checkbox`, `combobox` — semua primitive `@base-ui/react`) + komponen reusable (`FormField` dengan red-asterisk `required`, `BottomSheet` dengan `headerAction`, `PageHeader`, `SurfaceCard`, `InfoRow`, `SettingsMenuItem`), font `@fontsource-variable/plus-jakarta-sans`, token warna di `index.css` (`--color-popover`, `--color-accent`, dll).
- **Tombol**: mengikuti FigCraft dengan teks tebal, radius 16 px, tombol utama tinggi 54 px, aksi reguler 44 px, tombol ikon bulat 44 px, garis `outline` menggunakan token border, dan opacity 40% saat nonaktif.
- **Arsitektur**:
  - `apps/web/src/services/`: `auth-service.ts`, `settings-service.ts` (+ `getOverrides`, `deleteKey`, `deleteValue`), `branch-service.ts`, `user-service.ts`, `client-service.ts`, `work-order-service.ts` (multipart upload + `workOrderPhotoUrl`)
  - `apps/web/src/hooks/`: `use-settings.ts`, `use-branches.ts`, `use-users.ts`, `use-clients.ts`, `use-work-orders.ts` (list/create/update/delete/accept/reject/uploadPhoto/photos, tipe `WorkOrderFilters`)
  - `apps/web/src/lib/`: `image.ts` (kompresi canvas JPEG max 1280px q0.8), `format.ts` (formatter rupiah, tanggal/waktu, client, inisial, dan payload)
  - `apps/web/src/components/<feature>/`: form sheet terpisah (`CreateKeySheet`, `EditValueSheet` dengan target Global/Cabang + hapus override, `CreateBranchSheet`, `EditBranchSheet`, `CreateUserSheet`, `EditUserSheet`, `CreateWorkOrderSheet`, `EditWorkOrderSheet`, `CompleteWorkOrderSheet`, `WoDetailSheet`, `WoFilterSheet`, `RejectWorkOrderSheet`, `CreateClientSheet`, `PhotoInput`, `PhotoView` read-only + zoom, `WoBadges`)
- **Halaman Selesai**:
  - `/login` (`login-page.tsx`)
  - `/` (`HomeDispatcher`: `admin-home-page.tsx` jika punya `report-view_profit`, selain itu `karyawan-home-page.tsx`; `BottomNav` juga digate oleh permission, tanpa kondisi nama role)
  - `/work-orders` (`work-orders-page.tsx`): search + tombol filter (bottom sheet: waktu/cabang/karyawan/pembayaran, badge filter aktif), tombol "Tambah pekerjaan" full-width, list infinite scroll; klik item → detail read-only (nested edit sheet menumpuk dari header); create sheet: branch hidden single-branch, **client Combobox searchable** (`ui/combobox.tsx`, Base UI) + inline "Client belum ada? Buat baru" (auto-select setelah dibuat), switch self-report/assign, `PhotoInput` tile (label + required star di atas, preview blob auth, error ring inline, timestamp); edit sheet: gating harga (`wo-view_price`), gating payment (`wo-status_hutang`/`wo-status_lunas`), status terkunci saat `DONE`, reject reason
  - **Work Order UX (terkini)**: PhotoInput/PhotoView pakai aspect `4/3` (persegi panjang landscape); input foto dipindah ke akhir form (setelah semua field, sebelum tombol submit) di create/edit/complete sheet; edit sheet tombol simpan `type="button"` + `onClick={form.handleSubmit(...)}` karena di luar `<form>`; title item/ sheet memprioritaskan `Nama Client — Showroom` (`woClientTitle`), plat nomor sebagai chip hitam-putih mono (`rounded-md`); label "Plat nomor" (bukan nomor polisi); badge status berwarna (PENDING abu, ASSIGNED biru, DOING amber, REJECTED merah, DONE hijau; HUTANG oranye, LUNAS hijau); foto layout vertikal (bukan grid 2 kolom); gambar klik → zoom via `react-medium-image-zoom` (blob auth); `#id` dihapus dari card; CTA "Selesaikan" di card list untuk WO `DOING` milik user; field kosong (kendaraan/deskripsi) tidak dirender (tanpa fallback "-")
  - **Create WO flow**: toggle "Untuk diri sendiri" menentukan flow. Off (assign ke karyawan lain) → input foto disembunyikan sejak toggle dimatikan (tanpa menunggu karyawan dipilih), status `PENDING`. On (diri sendiri) → `assignedTo` direset, foto after wajib, status langsung `DONE`.
  - **Sticky submit di BottomSheet**: semua sheet berbentuk form menaruh tombol submit di prop `footer` `BottomSheet` (fixed di bawah, tidak ikut scroll) dengan atribut `form="<id>"`; `edit-value-sheet` (CMS) dikecualikan karena punya banyak tombol simpan per cabang.
  - **List `/work-orders`**: item `PENDING` milik user menampilkan CTA "Terima tugas" + "Tolak" (sama seperti home karyawan). Item `DONE` menampilkan tanggal dan jam selesai dari `completedAt` dalam waktu Jakarta jika tersedia.
  - **Pencarian & filter URL**: pencarian daftar WO, client pada form WO, CMS, dan Permission memakai `debounce-fn` (300 ms); teks input tetap responsif. Query string menyimpan pencarian dan filter WO, tab/pencarian CMS, pencarian Permission, rentang Audit Log, filter cabang/jenis Keuangan, dan filter cabang Beranda Admin; refresh mengembalikan state.
  - **Pilihan cabang Beranda Admin**: semua admin memakai shadcn `Tabs` dengan scroll horizontal, tanpa perbedaan berdasarkan permission. Pilihan tersimpan sebagai `branchId` di URL.
  - **Bulk status pembayaran**: pilih WO `DONE` yang belum tutup buku, lalu ubah ke Hutang/Lunas sesuai permission. `PATCH /api/work-orders/bulk-payment` memvalidasi cabang dan status dalam batch D1 atomik, menyinkronkan pemasukan, dan mencatat audit. Cache WO dan keuangan diperbarui setelah berhasil.
  - **Daftar WO dan pagination**: mode pilih menyembunyikan pekerjaan yang tidak memenuhi syarat. Infinite scroll memuat halaman berikutnya secara otomatis dan menyimpan jumlah halaman pada parameter URL `pages`; pencarian dan filter baru meresetnya. Logika halaman dipisahkan ke `use-work-orders-page.ts`, dengan komponen daftar dan bulk payment terpisah.
  - **Home karyawan**: section "Tugas" disembunyikan jika kosong (tanpa empty state); section baru "Pekerjaan terakhir" (5 WO `DONE` terbaru milik user, klik → `WoDetailSheet`) dengan tautan "Lihat semua" ke `/work-orders`; helper `formatDate` di `lib/format.ts` (tanggal memakai `updatedAt`).
  - **Flow tugas karyawan**: `PENDING` → Terima/Tolak di home; `DOING` → tetap tampil di home dengan CTA "Selesaikan" → `CompleteWorkOrderSheet` (inputan sama dengan edit sheet minus status: foto before/after wajib after, plat, kendaraan, deskripsi, harga gated) → submit = upload foto + `workStatus: DONE` otomatis
  - **Penugasan ulang**: pekerjaan `REJECTED` dapat ditugaskan ke karyawan aktif lain dari cabang pekerjaan melalui beranda admin atau detail pekerjaan; form hanya meminta karyawan dan cache WO dimuat ulang setelah berhasil.
  - `/expenses` (`expenses-page.tsx`, label "Keuangan"): selector cabang, ringkasan kas (`report-view_profit`), pencatatan pengeluaran (`exp-create`), dan daftar transaksi dengan filter jenis (`exp-view_all`); user tanpa kedua permission melihat daftar/ringkasan di-redirect ke `/`. Hook di `hooks/use-expenses.ts`.
  - **Keuangan**: filter rentang tanggal tersimpan di URL; pengeluaran mendukung kategori CMS per cabang, tanggal, dan foto struk; tab Piutang mendukung pelunasan; tab Tutup Buku menyediakan preview, konfirmasi, dan riwayat per cabang. Catatan lama tanpa tanggal memakai tanggal pembuatan Jakarta. Migrasi lokal `0007` telah diterapkan.
  - **Ringkasan dan filter Keuangan terkini**: tab Transaksi/Piutang/Tutup Buku menggunakan segmented tab; tombol filter di header membuka bottom sheet tanggal dan jenis transaksi. Ringkasan kas dan feed default mencakup tanggal 1 sampai hari ini waktu Jakarta, atau rentang yang dipilih. Pemilih periode membuka daftar buku yang sudah ditutup sesuai cakupan cabang dan menuju detail arsip. Kartu kas menampilkan Masuk, Keluar, dan total Piutang/N/A yang masih terbuka dari semua periode (tidak termasuk kas; nominal mengikuti izin harga).
  - **Detail buku tertutup**: riwayat pemasukan dan pengeluaran yang terhubung ke buku ditampilkan per tanggal, terbaru lebih dulu, dan halaman tambahan digabungkan ke kelompok tanggal yang sama. Ringkasan berasal dari arsip; nama client dan kendaraan pada transaksi berasal dari data saat ini.
  - **Bulk pelunasan piutang**: pilih hingga 500 piutang yang dimuat, termasuk dari periode tertutup. `POST /api/work-orders/bulk-settle` memvalidasi permission, cakupan cabang, status, dan pemasukan terdahulu dalam batch atomik; seluruh pilihan ditolak jika satu tidak valid. Pemasukan dan audit dicatat untuk tiap pekerjaan.
  - **Tampilan piutang dan transaksi**: piutang dikelompokkan berdasarkan client dengan total keseluruhan dan halaman berikutnya digabungkan ke client yang sama; badge membedakan N/A dan Hutang, dan item dapat dipilih dengan klik saat mode pilih. Transaksi dikelompokkan dalam kartu per hari dan menampilkan jam pencatatan WIB. Pemasukan pekerjaan menampilkan nama client, showroom jika ada, plat, dan kendaraan; klik membuka detail pekerjaan.
  - **Harga pekerjaan lunas**: perubahan harga sebelum tutup buku memperbarui nominal transaksi pemasukan yang sama dan mempertahankan status Lunas; tidak ada piutang selisih otomatis. Cache daftar transaksi belum diinvalidasi oleh edit pekerjaan dan dapat sementara menampilkan nilai lama.
  - **Aturan Tutup Buku**: bulan kalender Jakarta yang sudah berakhir; transaksi dan pekerjaan selesai dipilih menurut bulan masing-masing. Penutupan atomik menolak periode ganda, ringkasan yang berubah, dan pekerjaan lama tanpa tanggal selesai. Pelunasan hutang dari periode tertutup dicatat sebagai pemasukan baru pada hari pelunasan.
  - `/profile` (`profile-page.tsx`)
  - `/settings` (`settings-page.tsx`)
  - `/settings/cms` (`cms-page.tsx` — `?tab=all|single|list`, dynamic input sesuai tipe)
  - `/settings/branches` (`branches-page.tsx` — infinite scroll CRUD)
  - `/settings/users` (`users-page.tsx` — infinite scroll CRUD + role/branches/direct permissions)
  - `/settings/roles` (`roles-page.tsx` — list role, tambah role, atur permission pakai `Switch`)
  - `/settings/permissions` (`permissions-page.tsx` — daftar permission per modul)
  - `/settings/audit-logs` (`audit-logs-page.tsx` — filter rentang tanggal, infinite scroll, detail payload)

## 5. Cakupan yang belum tersedia atau belum diverifikasi

- Belum ada halaman frontend `/clients`, `/locations`, atau chart dashboard. Tutup buku tersedia sebagai tab di `/expenses` dan detail di `/closings/:id`; tidak ada halaman daftar `/closings` terpisah.
- Feed Keuangan, pemilihan periode arsip, dan riwayat transaksi buku tertutup perlu pemeriksaan API serta visual browser; pengujian typecheck dan registrasi route tidak membuktikan perilaku runtime.
- Cache transaksi Keuangan belum diinvalidasi saat harga pekerjaan diedit, sehingga nominal dapat sementara tertinggal.
