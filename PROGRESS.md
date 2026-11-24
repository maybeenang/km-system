# PROGRESS.md — bengkel-erp

## Pencarian client pada form dan filter — 24 November 2026

- Mengganti pemilih client di form pekerjaan dan filter piutang dengan React Select, pencarian server dengan debounce dan pagination otomatis saat daftar digulir. Pilihan tetap tersimpan saat hasil pencarian berubah; pada filter piutang daftar terbuka ke atas dan tingginya dibatasi. Tinggi input mengikuti komponen input aplikasi.
- Typecheck dan build web lulus. Commit `42e22c2` dipublikasikan ke Cloudflare Pages `km-web` (deployment `1301e1aa`, branch produksi `main`); domain produksi menyajikan aset yang sama dan health API mengembalikan HTTP 200. Verifikasi visual pada browser belum dilakukan.

## Perbaikan koneksi database produksi — 24 November 2026

- Log Worker produksi menunjukkan HTTP 500 pada sejumlah endpoint akibat timeout menunggu slot pool database. Origin Hyperdrive `bengkel-pg-prod` diperbarui dari transaction pooler Sumobase (port 6432) ke koneksi PostgreSQL langsung (port 65437), sehingga Hyperdrive menangani pooling ke origin; batas koneksi tetap 20 dan konfigurasi cache tidak diubah. Binding Worker tetap sama dan tidak memerlukan deploy ulang kode.
- Koneksi direct diverifikasi dengan `SELECT 1`; setelah perubahan, `GET /api/health` menghasilkan HTTP 200 dan delapan request paralel juga berhasil. Endpoint terautentikasi belum diverifikasi karena tidak menggunakan sesi user.

## Scroll restoration, pemulihan alokasi, tutup buku ke Profil, mode Semua cabang, filter/search Keuangan & tab Pengeluaran — 24 November 2026

- **State scroll antar halaman/tab**: menambahkan penyimpanan posisi scroll per `pathname + search` di `apps/web/src/lib/scroll-restoration.ts` dan `PageTransitionRoutes` (`apps/web/src/components/layout/page-transition-routes.tsx`) menggunakan `history.scrollRestoration = "manual"` serta `ResizeObserver` + `requestAnimationFrame` agar scroll kembali ke posisi semula saat kembali dari detail atau berpindah tab.
- **Pemulihan fitur alokasi berbasis permission**: memasang kembali route `/api/allocations` di `apps/api/src/index.ts`, snapshot alokasi saat tutup buku di `apps/api/src/services/closing-service.ts`, editor `AllocationEditor` di `apps/web/src/pages/branch-detail-page.tsx`, laporan alokasi di `apps/web/src/pages/closing-detail-page.tsx`, ringkasan alokasi di transaksi/kas (`FinanceCashSummary` & `DailyAllocation`), serta tab `Alokasi` di `ExpensesPage` yang otomatis hanya tampil bila cabang aktif memiliki konfigurasi alokasi (dan wajib memilih satu cabang spesifik).
- **Tutup buku dipindah ke Profil**: menambahkan halaman `apps/web/src/pages/closings-page.tsx` (`/closings`, back ke `/profile`), item menu `Tutup buku` di `apps/web/src/pages/profile-page.tsx` berbasis permission `report-view_profit`, serta pembaruan `AdminHomePage`, `ClosingDetailPage`, dan `route-transition.ts`. Tab `Tutup buku` dihapus dari `ExpensesPage`.
- **Mode "Semua cabang"**: menambahkan `optionalBranchQuery` di `apps/api/src/middlewares/branch-query.ts` dan dukungan `branchId` opsional pada endpoint `work-orders`, `expenses`, `closings`, `locations`, serta `bulk-settle`/`bulk-payment` (`packages/shared/src/finance.ts`, `bulk-payment.ts`); memperbarui `useBranchScope` (`apps/web/src/hooks/use-branch-scope.ts`) agar default ke `Semua cabang` bila user memiliki > 1 cabang dan menyediakan dropdown pilih cabang di sheet tambah Pekerjaan/Pengeluaran/Pemasukan saat mode `Semua cabang`.
- **Tab Pengeluaran, Search & Filter Keuangan + Sembunyikan Jumlah saat Filter/Search**: menambahkan tab `Pengeluaran` (`ExpensesOnlyPanel`, `ExpenseOnlyFilterSheet`), filter Piutang (`ReceivablesFilterSheet`: rentang tanggal, status `HUTANG`/`N/A`, dan client), search bar `q` (debounced) pada `Transaksi`, `Piutang`, dan `Pengeluaran`, serta menyembunyikan ringkasan total & jumlah grup per client ketika pencarian atau filter aktif (`hideTotals`).
- **Bulk select per client di Piutang**: menambahkan checkbox grup di header nama client (`ReceivablesPanel` + `Checkbox` dukungan `indeterminate`) untuk memilih/membatalkan seluruh piutang client yang tampil, menonaktifkan sementara link ke detail client saat mode pilih aktif, termasuk dukungan grup `Tanpa client`.
- **Perbaikan bug infinite loop Vitest**: menstabilkan referensi `singleBranchId` pada `useEffect` di `CreateExpenseSheet`, `CreateIncomeSheet`, dan `CreateWorkOrderSheet` agar tidak terjadi `form.reset` berulang.
- **Accordion Piutang & konversi N/A -> HUTANG**: mengubah header grup client di `ReceivablesPanel` menjadi accordion (buka/tutup lewat container header termasuk saat mode bulk select, sementara checkbox header hanya memilih item client tersebut) serta menambahkan aksi **Jadikan piutang** (satuan & bulk melalui `bulkUpdatePayment`, termasuk item pada periode tutup buku dengan tetap mempertahankan `closingId`).
- **Nomor HP client wajib & posisi filter Keuangan**: mewajibkan `phone` saat pembuatan client baru (`POST /api/clients` di `apps/api/src/routes/clients.ts` dan `CreateClientSheet`, sambil tetap mengizinkan client historis tanpa nomor HP untuk diedit lewat `PATCH`), serta memindahkan tombol filter `Keuangan` di `ExpensesPage` ke sebelah kanan input pencarian.
- **Normalisasi timestamp PostgreSQL (`+00`)**: menormalkan `TIMESTAMPTZ`/`TIMESTAMP` di `apps/api/src/db/client.ts` (`normalizePgTimestamp` + patch `getTypeParser` per-query `node-postgres` sehingga override Drizzle tidak mengembalikan string mentah `+00`), memperbarui `parseTimestamp` serta formatter tanggal/waktu di `apps/web/src/lib/format.ts`, dan memformat waktu pada `AuditLogsPage` serta `AuditDetailSheet`.
- **Format otomatis input harga & angka (`react-number-format`)**: menambahkan `react-number-format` (`5.4.5`) serta komponen `CurrencyInput` (`Rp `) dan `NumericInput` (pemisah ribuan `.`, desimal `,`) di `apps/web/src/components/ui/currency-input.tsx`, lalu menerapkannya ke seluruh input harga pekerjaan (`CreateWorkOrderSheet`, `EditWorkOrderSheet`, `CompleteWorkOrderSheet`, `EditPriceSheet`), nominal kas (`CreateExpenseSheet`, `CreateIncomeSheet`), rumus alokasi (`AllocationEditor`), dan pengaturan angka CMS (`DynamicSettingInput`).
- **Verifikasi & Deployment Produksi (`89f873a`)**: typecheck `tsc --noEmit` untuk `apps/api` dan `apps/web` lulus (`0` error); Vitest `@bengkel/api` (`src/db/client.test.ts`, `src/routes/routes.test.ts`, `src/services/payment-flow.integration.test.ts`: **3 files / 35 tests**) dan Vitest `@bengkel/web` (**13 files / 36 tests**) lulus. Worker API `bengkel-api-prod` dideploy ke `https://km-api.maybeenang.dev` (Version ID `d41d2851-d6c7-44da-99da-96a0a7c41766`, `GET /api/health` -> `HTTP/2 200` dengan `permissionsCount: 14`), dan build produksi `apps/web` (`VITE_API_URL=https://km-api.maybeenang.dev`, termasuk service worker PWA) dipublikasikan ke Cloudflare Pages `km-web` (`https://ad26c986.km-web-7o4.pages.dev`, domain `https://km-web.maybeenang.dev/` -> `HTTP/2 200`).

## Cutover penuh ke PostgreSQL 16 & Cloudflare Hyperdrive — 24 November 2026

- Memindahkan seluruh backend `@bengkel/api` dari Cloudflare D1 (SQLite) ke PostgreSQL 16 (Sumobase) dengan driver `pg` (`node-postgres`), `drizzle-orm/node-postgres`, serta `compatibility_flags = ["nodejs_compat"]`; detail rencana, checklist TODO per fase, rekonsiliasi, dan panduan operasional terdokumentasi di `MIGRASI-D1-KE-POSTGRESQL.md`.
- Menulis ulang seluruh 26 tabel & index performa di `apps/api/src/db/schema.ts` ke `drizzle-orm/pg-core`, menghasilkan baseline migrasi `apps/api/drizzle/0000_perfect_jean_grey.sql`, memperbarui `apps/api/src/db/seed.sql` untuk PostgreSQL, serta mengonversi seluruh routes, services, middlewares, dan helpers (`apps/api/src/db/client.ts` dengan pool request `max: 2` dan parser `int8`/`numeric`/`timestamp`).
- Mem-port seluruh 12 file test database/integration & `apps/api/src/routes/routes.test.ts` ke `@electric-sql/pglite` (`apps/api/src/test-helpers/pglite.ts`). Verifikasi: `tsc --noEmit` (`shared`, `api`, `web`) lulus tanpa error, `apps/api` Vitest **15 files / 86 tests passed**, dan `apps/web` Vitest **10 files / 24 tests passed**.
- Membuat `apps/api/scripts/migrate-pg.mjs` (idempoten via `schema_migrations`, retry koneksi Supavisor, opsi `--seed`) dan `apps/api/scripts/migrate-sqlite-to-pg.mjs` (transfer seluruh 26 tabel secara atomik + reset 16 sequence `setval` + rekonsiliasi jumlah & nominal keuangan).
- Mengekspor D1 produksi (`bengkel-db-prod`) secara penuh ke `apps/api/.private/prod-before-pg-cutover.sql` dan memigrasikannya ke PostgreSQL Sumobase dengan rekonsiliasi 100% cocok: **644** klien, **6.708** work orders (total **Rp1.340.600.000**), **6.362** transaksi (`INCOME` **Rp1.273.650.000**, `EXPENSE` **Rp200.000**), **55** tutup buku, **6.317** snapshot pekerjaan (**Rp1.235.250.000**), dan **64** audit logs. D1 remote tetap dibiarkan utuh sebagai backup historis.
- Mengonfigurasi Cloudflare Hyperdrive `bengkel-pg-prod` (`fb629b98e3a74c34a041281503c18d0f`) pada `apps/api/wrangler.toml` (menggantikan binding D1) dan men-deploy `bengkel-api-prod` (Version ID `b5344093-d42a-493b-8aef-c60e01c3cfd8`, domain `km-api.maybeenang.dev`). Probe live endpoint produksi terverifikasi (`GET /api/health` -> `200` dengan `permissionsCount: 14`; `POST /api/auth/login` negative tests -> `401`) dan audit repo tidak menemukan kebocoran kredensial.

## Optimasi kuota Cloudflare Free Tier & migrasi password Web Crypto — 24 November 2026

- Mengganti hashing password baru dan ganti sandi dari `bcryptjs` ke Web Crypto `PBKDF2-HMAC-SHA256` (`100_000` iterasi, `apps/api/src/lib/password.ts`) agar login tidak melampaui batas CPU 10 ms Workers Free Tier; verifikasi login (`auth-service.ts` + `POST /api/auth/login`) tetap menerima hash bcrypt lama dan melakukan auto-rehash ke PBKDF2 saat login berhasil.
- Menambahkan `app.onError` pada `apps/api/src/index.ts` agar error batas kuota harian D1 (`D1_ERROR.*limit`) mengembalikan JSON `HTTP 503` yang jelas alih-alih `HTTP 500` teks polos.
- Menambahkan 18 index non-destruktif pada `apps/api/src/db/schema.ts` dan menghasilkan migrasi `apps/api/drizzle/0025_concerned_tana_nile.sql` (diterapkan ke D1 lokal, `PRAGMA foreign_key_check` kosong, serta `EXPLAIN QUERY PLAN` query ringkasan piutang, dashboard, kas, feed keuangan, dan daftar pekerjaan terverifikasi memakai `SEARCH ... USING INDEX` / `COVERING INDEX`).
- Menulis ulang filter tanggal WIB di `dashboard-service.ts`, `work-order-service.ts`, dan `expense-service.ts` memakai batas waktu UTC sargable (`apps/api/src/lib/jakarta-date.ts`), serta menyimpan `transaction_date` eksplisit saat pembuatan transaksi manual.
- Mengurangi refetch agresif di frontend: `apps/web/src/lib/queryClient.ts` (`staleTime: 60_000`, `refetchOnMount: true`, `refetchOnWindowFocus: true`) dan `apps/web/src/hooks/use-sync-session.ts` (interval 5 menit dengan cooldown `visibilitychange` 60 detik).
- Memperbaiki ketidakcocokan kolom pada dua fixture test lama (`allocations.integration.test.ts` dan `receivables.integration.test.ts`).
- Verifikasi: typecheck `shared`, `api`, dan `web` lulus; seluruh 15 file / 86 test API dan 10 file / 24 test web lulus. Belum dideploy ke Cloudflare produksi karena D1 produksi sedang melewati batas tulis harian.

## Publish data Excel baru ke produksi — 24 November 2026

- Data operasional D1 produksi diganti dari tiga file Excel baru `(1)` dengan status N/A dipertahankan, melalui satu impor SQL setelah backup dan simulasi pada salinan produksi. Data master akun, cabang, role, permission dan pengaturan identik sebelum/sesudah; data operasional produksi identik dengan lokal. Foreign key kosong.
- Hasil produksi: 644 client, 6.708 pekerjaan, 6.359 transaksi, 55 tutup buku, 6.317 snapshot pekerjaan, pemasukan Rp1.273.250.000, dan piutang 402 pekerjaan/Rp80.200.000. Konfigurasi dan snapshot alokasi kosong. Backup produksi disimpan di `.private/backup-prod-sebelum-publish-excel-20261124.sql`.
- Build web produksi lulus dan dipublikasikan ke Pages (`a7bb1091.km-web-7o4.pages.dev`); domain web menyajikan asset terbaru dan health API normal. Verifikasi interaksi browser/perangkat dan profil terautentikasi masih terbuka.

## Migrasi Excel baru ke lokal — 24 November 2026

- Atas keputusan pengguna, status N/A Bekasi historis dipertahankan sebagai N/A. Hanya tiga file Excel berakhiran `(1)` digunakan sebagai sumber impor; konfigurasi privat diperbarui ke file tersebut dan aturan konversi N/A dinonaktifkan.
- Database lokal dicadangkan sebagai `sebelum-migrasi-lokal-file-baru`, lalu data operasional dibersihkan dan diganti melalui transaksi dengan data hasil ekspor yang diuji terisolasi. Akun, cabang, role, permission dan pengaturan tidak berubah. Hasil: 644 client, 6.708 WO, 6.359 transaksi, 55 tutup buku, 6.317 snapshot WO, pemasukan Rp1.273.250.000, piutang 402 WO/Rp80.200.000, serta 0 konfigurasi/snapshot alokasi. Integrity check `ok` dan foreign key kosong.
- Produksi kemudian diperbarui sesuai catatan di atas. Hasil dan tampilan aplikasi lokal belum diperiksa langsung di browser.

## Persiapan migrasi Excel baru — 24 November 2026

- Backup D1 lokal dan ekspor D1 produksi telah dibuat secara privat; akun, cabang, role, permission dan pengaturan kedua database identik saat backup. Bucket foto produksi kosong. Tujuh baris Bekasi yang dikecualikan dalam konfigurasi lama cocok dengan file sebelumnya.
- File Excel baru diuji pada database terisolasi dengan dua skenario: mempertahankan N/A Bekasi historis menghasilkan 6.708 WO, pemasukan Rp1.273.250.000 dan 402 piutang/Rp80.200.000; konversi N/A ke Lunas seperti migrasi sebelumnya menghasilkan 6.708 WO, pemasukan Rp1.304.850.000 dan 244 piutang/Rp48.600.000. Kedua skenario mempertahankan master serta lolos pemeriksaan foreign key dan rekonsiliasi staging. Pengguna memilih mempertahankan N/A; hasil sudah diterapkan ke lokal sebagaimana tercatat di atas.

## Pengubahan profil sendiri — 24 November 2026

- Implementasi profil dan panduan migrasi ulang telah di-commit bersama.

- Pengguna terautentikasi dapat mengubah nama, username, email, dan nomor HP melalui sheet Profil. Validasi bersama memeriksa format, panjang dan benturan identitas login; email dan nomor HP dapat dikosongkan. Hak akses, role, dan cabang tidak dapat diubah melalui endpoint profil.
- `PATCH /api/auth/me` memperbarui data akun sendiri dan mencatat audit secara atomik; perubahan email membatalkan kode ganti sandi aktif. Respons sesi menyertakan email dan UI memperbarui sesi setelah penyimpanan. Email baru belum melalui verifikasi kepemilikan terpisah.
- Typecheck shared, API, dan web serta build web produksi lulus; Hono CLI dapat membaca routes. API Worker `9bcee086-bd89-4f41-b2af-60a2d1aa266a` dan web Pages `138a2678.km-web-7o4.pages.dev` dideploy dan di-push dalam commit `a6cf144`. Percobaan request Hono CLI pada runtime Node tanpa binding menghasilkan HTTP 500 sebelum mencapai route; alur profil terautentikasi belum diverifikasi runtime/browser.

## Tanggal dan waktu Piutang — 24 November 2026

- Perubahan tanggal Piutang dan posisi ikon refresh telah di-commit bersama.

- Endpoint daftar Piutang mengembalikan `completedAt` untuk setiap pekerjaan melalui tipe bersama; item Piutang menampilkan tanggal dan waktu selesai dalam WIB ketika tersedia, bersama status tutup buku. Typecheck shared, API, dan web serta build web produksi lulus; Hono CLI membaca routes. API Worker versi `5cef6365-7d3a-4186-8ac4-24636dd297d7` dan web Pages `bf62636a.km-web-7o4.pages.dev` telah dideploy; health API dan asset/service worker pada domain produksi terverifikasi. Tampilan dan respons Piutang terautentikasi belum diuji langsung.

## Penempatan tombol refresh — 24 November 2026

- Tombol refresh diubah menjadi ikon tanpa label visual dan ditempatkan di sisi kanan header halaman yang sudah ada, termasuk halaman dengan filter atau profil; tidak lagi menambah baris di atas halaman. Status tarik dan refresh tetap tersedia, termasuk label aksesibilitas pada tombol. Typecheck dan build web lulus; sudah dideploy ke Pages produksi, tetapi tampilan belum diuji di browser.

## Akses localhost dan pembaruan PWA — 24 November 2026

- Implementasi refresh data, localhost, dan pembaruan PWA telah di-commit bersama.

- Gate instalasi PWA dilewati untuk hostname localhost, 127.0.0.1 dan loopback IPv6; produksi pada domain publik tetap memerlukan mode aplikasi terinstal. Inisialisasi sesi juga berjalan pada localhost.
- Pendaftaran service worker menggunakan modul pembaruan otomatis, dengan pemeriksaan saat mulai, kembali terlihat/online, dan setiap 15 menit ketika terlihat. Worker baru memuat ulang halaman saat mengambil alih; input yang belum disimpan dapat hilang. Versi lama yang sudah berjalan sebelum perubahan ini mungkin perlu ditutup dan dibuka ulang agar kode pembaruan baru berjalan.
- Typecheck dan build web produksi lulus setelah menambahkan dependensi `workbox-window`. Diterbitkan ke Cloudflare Pages (`9cb4001b.km-web-7o4.pages.dev`); domain produksi menyajikan asset dan service worker yang identik dengan build. Pembaruan PWA terinstal dan interaksi pada perangkat/browser belum diverifikasi.

## Refresh data halaman — 24 November 2026

- Menambahkan tombol Perbarui di setiap halaman dan gesture tarik ke bawah dari puncak halaman untuk memperbarui data aktif tanpa memuat ulang dokumen atau menghapus input formulir. Gesture dikecualikan pada peta, form dan dialog/area scroll bersarang. Saat offline tombol dinonaktifkan dan kegagalan refresh diberi status.
- Query TanStack selalu mengambil ulang data saat halaman/query dibuka dan saat aplikasi kembali fokus. Refresh manual juga menyinkronkan sesi dan menandai cache lain kedaluwarsa. Typecheck web lulus; gesture sentuh dan alur browser/perangkat belum diverifikasi.

## Perbaikan bulk Piutang — 24 November 2026

- Tombol aksi bulk Piutang dirender melalui portal agar tetap menempel di bawah viewport saat daftar digulir; animasi panel sebelumnya membuat elemen fixed mengikuti konten. Typecheck dan build web dengan URL API produksi lulus dan sudah dideploy; belum diuji langsung di browser.
- Perbaikan bulk Piutang telah di-commit. Perubahan penonaktifan alokasi dan migrasi ulang produksi telah di-commit sebagai `e8d6930`.

## Penonaktifan alokasi dan migrasi ulang produksi — 24 November 2026

- Alokasi dilepas dari seluruh tampilan aktif, pendaftaran `/api/allocations`, dan proses tutup buku; kalkulator, service, route, komponen, skema dan kode terkait tetap disimpan untuk kemungkinan pemakaian kembali. Guard konsistensi transaksi dan pekerjaan tutup buku tetap ada secara terpisah dari alokasi. Dokumentasi endpoint diperbarui.
- Konfigurasi privat dan skrip migrasi spreadsheet tidak lagi menghitung atau mengekspor alokasi. D1 lokal dikembalikan ke snapshot dasar 3 cabang/9 user, di-seed ulang, lalu diimpor dari spreadsheet; ekspor SQL dibuat ulang. Hasil lokal: 636 client, 6.685 WO, 6.517 transaksi, 55 tutup buku, 6.317 snapshot WO, 0 konfigurasi dan 0 snapshot alokasi; kas masuk Rp1.304.850.000 dan piutang 221 WO/Rp44.000.000. Integrity check `ok` dan foreign key kosong.
- D1 produksi `bengkel-db-prod` dikosongkan dan diimpor ulang dari bootstrap yang mempertahankan ID dan 52 file SQL. Percobaan pertama berhenti karena bootstrap generik membuat ID baru; reset dan impor diulangi dengan ID identik, lalu jumlah di atas dan foreign key kosong diverifikasi pada produksi. Bucket R2 tidak direset.
- Worker `bengkel-api-prod` dideploy (version `bbaa1e17-01c1-441f-a22e-61b1502e8973`); Pages `km-web` dideploy ulang dengan `VITE_API_URL=https://km-api.maybeenang.dev`. Domain web mengembalikan 200 dengan asset baru, health API 200, dan endpoint alokasi 404. Interaksi login/PWA dan tutup buku langsung belum diperiksa.
- Typecheck shared/API/web dan Hono CLI routes lulus. Atas izin eksplisit pengguna, build web dijalankan dan berhasil; Vite mengeluarkan peringatan ukuran bundle. Test suite tidak dijalankan sesuai aturan verifikasi repository.

## Penyiapan & deployment produksi Cloudflare — 23 November 2026

- Database D1 produksi `bengkel-db-prod` (`20514831-a4e2-45bf-b056-b5c6aa1500a4`, region APAC) dibuat dan menerima seluruh 25 migrasi Drizzle (`0000`–`0024`), `apps/api/.private/bootstrap.sql`, serta 52 file SQL migrasi spreadsheet (`branches`: `3`, `users`: `9`, `clients`: `636`, `work_orders`: `6.685`, `expenses`: `6.517`, `monthly_closings`: `55`, `allocation_snapshots`: `55`, `allocation_configs`: `7`; `PRAGMA foreign_key_check` kosong).
- Environment `[env.production]` ditambahkan di `apps/api/wrangler.toml` dan Worker `bengkel-api-prod` sudah dideploy ke `https://km-api.maybeenang.dev` beserta trigger cron `0 17 * * *`, binding R2 `PHOTOS_BUCKET` → `bengkel-photos-prod` (APAC), secret `JWT_SECRET` + `RESEND_API_KEY`, dan verifikasi live CORS untuk `https://km-web.maybeenang.dev` (`HTTP/2 401 {"error":"Unauthorized"}`).
- Proyek Cloudflare Pages `km-web` (`km-web-7o4.pages.dev`) dibuat dengan `VITE_API_URL=https://km-api.maybeenang.dev`, custom domain `km-web.maybeenang.dev`, dan CNAME DNS ter-proxy pada zona `maybeenang.dev`. Toggle tema Terang/Gelap pada `ProfilePage` dihapus, lalu build produksi terbaru `apps/web` (`tsc -b && vite build`, termasuk service worker PWA) dideploy ke `https://km-web.maybeenang.dev` dan terverifikasi live (`HTTP/2 200`).
- Menambahkan PWA-only gate & tombol instalasi (`apps/web/src/hooks/use-pwa-install.ts`, `apps/web/src/components/layout/pwa-install-gate.tsx`, `apps/web/src/app.tsx`, meta tag standalone iOS di `apps/web/index.html`) sehingga aplikasi hanya dapat diakses ketika dibuka dari PWA yang terinstal (`display-mode: standalone` / `navigator.standalone`) dan menampilkan tombol instalasi (`beforeinstallprompt`) atau panduan tambah ke layar utama saat dibuka melalui tab browser.
- Seluruh konfigurasi produksi (`apps/api/wrangler.toml`), penghapusan toggle tema profil, serta implementasi PWA-only gate telah diverifikasi (`tsc --noEmit`, `vitest run`), dideploy ke `https://km-web.maybeenang.dev`, dan di-commit bersama.

## Animasi transisi halaman & interaksi native PWA — 23 November 2026

- Menambahkan transisi perpindahan halaman native berbasis View Transitions API melalui `PageTransitionRoutes` (`apps/web/src/components/layout/page-transition-routes.tsx`, `apps/web/src/lib/route-transition.ts`) dengan arah otomatis (`push` slide + parallax untuk masuk sub-halaman, `pop` slide kembali, `tab` cross-fade antar tab `BottomNav` dengan navigasi bawah tetap anchored, serta `fade` pada `/login`), dukungan fallback CSS, guard *edge swipe-back* iOS Safari, dan `prefers-reduced-motion`.
- Menambahkan indikator geser mulus (`TabsPrimitive.Indicator`) pada `Tabs` (`apps/web/src/components/ui/tabs.tsx`), animasi masuk panel tab di `ExpensesPage`, efek tekan taktil di `Button`, `Switch`, `BottomNav`, dan `SettingsMenuItem`, pengaturan mobile `overscroll-behavior-y: none` + `touch-action: manipulation` di `apps/web/src/index.css`, serta haptic feedback opsional (`apps/web/src/lib/haptics.ts`).
- Typecheck (`shared`, `api`, `web`) dan unit test web (`vitest run`) lulus setelah perubahan.
- Implementasi animasi transisi halaman native dan mikro-interaksi PWA telah di-commit bersama.

## Penyesuaian penugasan pekerjaan (plat nomor opsional & default switch) — 23 November 2026

- Input `plateNumber` saat membuat pekerjaan dengan penugasan (`assignedTo` ke user lain) dan saat mengedit pekerjaan yang belum `DONE` dibuat opsional di API (`apps/api/src/routes/work-orders.ts`, `apps/api/src/services/work-order-service.ts`) maupun web (`CreateWorkOrderSheet`, `EditWorkOrderSheet`), sementara laporan langsung dan penyelesaian ke `DONE` tetap mewajibkan plat nomor.
- Pada `CreateWorkOrderSheet`, switch `Untuk diri sendiri` kini default `false` untuk user dengan izin `wo-assign` sehingga modal langsung membuka mode penugasan.
- Typecheck (`shared`, `api`, `web`), suite test API (`vitest run`), dan suite test web (`vitest run`) lulus setelah perubahan.
- Perubahan plat nomor opsional saat penugasan dan default switch `Untuk diri sendiri` (`false`) telah di-commit bersama.

## Penyesuaian alokasi migrasi & infinite scroll Keuangan — 23 November 2026

- Database D1 lokal di-rollback ke snapshot beku (`node apps/api/scripts/db-snapshot.mjs restore`), konfigurasi alokasi di `apps/api/.private/migration-config.json` disesuaikan (**Bitung**: mengecualikan `karyawan` & `bensin` dan menghitung ulang rumus turunannya; **Jakarta (Repan)**: mengecualikan `bensin` pada `2025-08` dan menghitung ulang `yayan`; **Bekasi (Eboy)**: tetap), lalu migrasi diterapkan ulang ke D1 lokal (`--apply-local`). `PRAGMA integrity_check` = `ok`, `PRAGMA foreign_key_check` kosong.
- Infinite scroll otomatis ditambahkan di fitur Keuangan melalui hook `apps/web/src/hooks/use-infinite-scroll.ts` dan komponen `apps/web/src/components/ui/infinite-scroll-sentinel.tsx` (mendukung viewport utama maupun container scroll `BottomSheet`, beserta tombol coba lagi saat fetch gagal), menggantikan tombol `Muat lebih banyak` pada daftar transaksi, piutang, riwayat tutup buku, sheet pilih periode tutup buku, dan riwayat transaksi detail tutup buku.
- Typecheck (`shared`, `api`, `web`) dan unit test web (`vitest run`) lulus setelah perubahan.
- Skrip migrasi spreadsheet, utilitas snapshot DB, pembaruan dokumentasi migrasi, serta implementasi infinite scroll fitur Keuangan telah di-commit bersama.

## Penyiapan skrip migrasi spreadsheet & user Farhan — 23 November 2026

- Folder `excels/` ditambahkan ke `.gitignore`. User `Farhan` (`farhan`, role `karyawan`, terhubung ke `Bitung` dan `Jakarta (Repan)`) ditambahkan ke D1 lokal dan diekspor ulang ke `apps/api/.private/bootstrap.sql`; `PRAGMA foreign_key_check` kosong.
- Seluruh keputusan pemetaan 3 file Excel (`Bitung`, `Jakarta (Repan)`, `Bekasi (Eboy)`) dan 7 `@lid` pekerja disimpan di `RANGKUMAN-MIGRASI-SPREADSHEET.md` dan `apps/api/.private/migration-config.json`.
- Skrip migrasi tanpa dependensi eksternal ditambahkan di `apps/api/scripts/migrate-spreadsheets.mjs` (`pnpm --filter @bengkel/api db:migrate-spreadsheets`) dengan mode `--dry-run`, `--apply-local`, dan `--export-sql`.
- Hasil `--dry-run` (belum menulis data ke D1 lokal): total `6.685` pekerjaan (`Bitung`: `4.553`, `Jakarta (Repan)`: `1.554`, `Bekasi (Eboy)`: `578`), `636` client unik (*case-insensitive*), total kas `Rp1.304.850.000`, dan piutang terbuka `221` WO (`Rp44.000.000`). Menunggu pengisian rumus alokasi historis sebelum menjalankan `--apply-local` dan ekspor produksi.
- Skrip snapshot D1 lokal (`apps/api/scripts/db-snapshot.mjs`, script `db:snapshot:freeze` & `db:snapshot:restore`) ditambahkan dan state DB lokal sebelum impor dibekukan ke `apps/api/.private/snapshots/pre-migration-frozen.sqlite` (`0400`, terverifikasi checksum & integritas) untuk rollback cepat bila diperlukan.
- Konfigurasi alokasi historis 3 cabang diisikan di `apps/api/.private/migration-config.json` dan migrasi dijalankan ke D1 lokal (`--apply-local`): `636` client, `6.685` WO (`368` terbuka di `2026-11`, `6.317` tertutup beserta `6.317` snapshot WO), `6.517` transaksi kas (`Rp1.304.850.000`), `221` piutang aktif (`Rp44.000.000`), `55` tutup buku (`2025-01`–`2026-10`) beserta `55` snapshot alokasi, `7` konfigurasi alokasi, dan `automatic_closing_config.start_period = 2026-11`. `PRAGMA integrity_check` = `ok`, `PRAGMA foreign_key_check` kosong. Siap diperiksa melalui web lokal; belum diekspor ke produksi.

## Persiapan skema migrasi spreadsheet — 23 November 2026

- Migrasi `0024` membuat `work_orders.client_id`, `work_orders.plate_number`, dan `closing_work_order_snapshots` (`client_id`, `client_name`, `plate_number`) menjadi nullable di level database untuk menampung data rekap historis/selisih tanpa membuat client atau plat nomor palsu. Validasi API (`createWoSchema`, `updateWoSchema`) dan formulir web tetap mewajibkan `clientId` dan `plateNumber` untuk input aplikasi normal.
- Query piutang (`listReceivables` + cursor `0:<id>`), penutupan buku (`LEFT JOIN clients` di `closing-service.ts`), pembentukan judul transaksi pemasukan WO (`CASE WHEN plate_number` tanpa hasil `NULL`), serta komponen web (`ClientLink`, detail/daftar WO, piutang, dan detail tutup buku) disesuaikan agar aman menangani `clientId` / `plateNumber` `null`.
- Migrasi `0024` diterapkan ke D1 lokal tanpa menghapus data setelah reset; `PRAGMA foreign_key_check` kosong. Typecheck `shared`/`api`/`web` dan suite test API & web lulus.
- Perubahan ekspor bootstrap, harga dasar bawaan Rp200.000, migrasi `0024` beserta penyesuaian API/web untuk `clientId`/`plateNumber` nullable, dan `RANGKUMAN-MIGRASI-SPREADSHEET.md` telah di-commit bersama.

## Reset untuk persiapan migrasi spreadsheet — 23 November 2026

- Bootstrap privat dapat diekspor dari D1 lokal melalui `pnpm --filter @bengkel/api db:export-bootstrap`: berisi cabang, user, hash password, peran/permission, relasi dan pengaturan tanpa data pekerjaan atau transaksi. File dikecualikan dari Git; prosedur produksi ada di `apps/api/BOOTSTRAP.md`. Verifikasi database SQLite terisolasi membandingkan sumber dan hasil setelah dua kali penerapan. Harga dasar bawaan D1 lokal dan seed dasar diubah menjadi Rp200.000.
- Atas permintaan pengguna, D1 lokal dihapus lalu dibangun kembali menggunakan 24 migrasi dan seed dasar. Pemeriksaan foreign key kosong; pelanggan, pekerjaan, transaksi, alokasi, tutup buku, absensi dan audit berjumlah nol. Tersisa `superadmin`, identitas sistem nonaktif dan `Cabang Pusat`, bersama peran, izin dan pengaturan dasar. Database remote tidak diubah.
- Pengguna akan membuat pengguna dan cabang untuk pemetaan spreadsheet. Pertahankan data tersebut saat merancang dan menjalankan migrasi; reset ini tidak menyetujui penghapusan data yang dibuat setelahnya.

## Urutan cabang dan beranda karyawan — 23 November 2026

- Perubahan rincian dan ringkasan alokasi di Keuangan telah di-commit bersama.
- Daftar transaksi Keuangan menampilkan hasil kolom dan kantong alokasi harian di bawah transaksi untuk setiap tanggal yang dimuat, bagi pengguna dengan izin laporan. Hari tanpa transaksi tetap tersedia di tab Alokasi; nilai alokasi tidak menambah transaksi kas. Typecheck web lulus.
- Kartu ringkasan Keuangan menampilkan total setiap kolom dan kantong sesuai cabang dan rentang tanggal, dengan pemisahan per bulan untuk rentang lintas bulan. Alokasi tidak mengubah kas bersih. Rentang terbuka atau lebih dari 24 bulan meminta pengguna mempersempit pilihan. Typecheck web lulus; browser belum diverifikasi.
- Perubahan urutan cabang, tombol tambah pekerjaan, dan posisi foto after telah di-commit bersama.
- Beranda karyawan menyediakan tombol tambah pekerjaan bagi user berizin dan memiliki cabang aktif; tombol membuka formulir pekerjaan yang sama seperti halaman daftar.
- Pada formulir tambah pekerjaan, input foto after ditampilkan paling atas untuk laporan langsung dan tetap wajib diisi. Typecheck web lulus setelah perubahan.
- Cabang memiliki urutan tampilan yang dapat diubah pada detail cabang. Angka lebih kecil tampil lebih dulu, urutan sama memakai ID, dan migrasi mempertahankan urutan cabang yang ada. API daftar menggunakan urutan tersebut dengan pagination; cabang baru ditambahkan di akhir.
- Migrasi `0023` diterapkan pada D1 lokal; pemeriksaan foreign key kosong dan urutan dua cabang yang ada dipertahankan. Typecheck shared, API, dan web lulus. Interaksi browser belum diverifikasi.

## Reset database lokal — 22 November 2026

- Commit `cf7c011` menyimpan perbaikan pemilih referensi dan ringkasan alokasi pada tab Tutup buku.
- Database D1 lokal dikosongkan dan seluruh 23 migrasi diterapkan kembali, lalu seed dasar dijalankan. Tersisa satu cabang awal, akun `superadmin`, identitas sistem nonaktif, peran, 14 permission, dan pengaturan default. Pelanggan, WO, transaksi, arsip, konfigurasi alokasi, absensi, dan audit kosong. Foreign key valid; tidak ada database remote yang diubah.
- Seed pelanggan contoh, override harga yang duplikatif, serta seed dan perintah demo dihapus dan disimpan dalam commit perubahan seed. Password awal akun development `superadmin` adalah `password123`. Test API 82 kasus dan typecheck API lulus setelah perubahan seed. Catatan audit data lama di bawah merupakan riwayat sebelum reset.

## Rencana — alokasi harian per cabang

- Tab Tutup buku menampilkan total bulan berjalan untuk setiap kolom dan kantong alokasi berdasarkan cabang aktif, di samping ringkasan kas. Nilai kantong adalah pengelompokan dan alokasi tidak dicatat sebagai transaksi kas.
- Perbaikan pemilih rumus: kolom alokasi yang tersedia kini ditampilkan langsung di pilihan jenis rumus dan tetap dapat dipilih melalui “Hasil kolom lain”. Test editor mencakup pemilihan kolom tersimpan dan penyimpanan referensinya; typecheck web lulus.
- **Status: implementasi kode selesai; verifikasi browser masih terbuka.** Alokasi harian, konfigurasi per cabang, konteks satu cabang, guard pembayaran, koreksi pelunasan lintas bulan, dan snapshot tutup buku sudah diimplementasikan. Test API/UI terisolasi, migrasi lokal, dan typecheck lulus; interaksi browser belum diverifikasi karena alat browser interaktif yang diwajibkan skill tidak tersedia pada sesi ini. Rincian dan item tersisa tersedia di [TODO-alokasi-harian.md](TODO-alokasi-harian.md).
- Migrasi `0020`–`0022` diterapkan di D1 lokal. Audit awal menemukan 80 pemasukan WO tanpa tanggal eksplisit yang masih memakai fallback tanggal pencatatan, dan tidak menemukan WO belum selesai dengan status pembayaran terisi, WO selesai tanpa tanggal selesai, atau pemasukan WO ganda. Tidak ada data yang dihapus. Migrasi lama `0003` dan seed diperbaiki agar inisialisasi database kosong tidak kehilangan kolom/akun/permission karena benturan ID; migrasi dan seed diuji dua kali di SQLite terisolasi.
- Verifikasi: typecheck shared/API/web, suite API (82 test), dan test komponen web dengan jsdom (8 test) lulus. Test integrasi pada database terisolasi hasil seluruh migrasi mencakup WO hutang, pemasukan manual, pelunasan, retry, koreksi pembayaran lintas bulan, snapshot, serta check-in/lokasi/jeda/check-out di dua cabang. Test web mencakup perpindahan cabang, penyusunan rumus/kantong, laporan beserta rumus, form pemasukan bercabang, dan penyelesaian WO sekaligus lunas. Snapshot menyimpan revisi konfigurasi dan guard mendeteksi perubahan revisi serta perubahan rincian meskipun total sama. Pembacaan laporan alokasi dilakukan dalam satu statement SQLite agar snapshot tutup buku, konfigurasi, dan sumber harian konsisten. Migrasi lokal sudah mutakhir dan `PRAGMA foreign_key_check` kosong. Tidak menjalankan dev server atau build.
- Pemilihan cabang aktif bersama diterapkan di beranda admin/karyawan, Keuangan, CMS, lokasi, daftar WO, dan riwayat pekerjaan client; pilihan disimpan per user di browser. Endpoint daftar/laporan dan transaksi massal yang terkait mewajibkan satu cabang dan memeriksa akses. Check-in dan pengiriman lokasi tetap lintas cabang. Form transaksi dan WO memakai cabang aktif. Navigasi/izin serta beberapa flow lain masih memerlukan verifikasi menyeluruh.
- Dasar nominal alokasi harian adalah pemasukan pelunasan WO pada tanggal status berubah menjadi `LUNAS` ditambah pemasukan manual pada tanggal transaksinya. Dasar jumlah pekerjaan adalah jumlah WO yang menjadi `DONE` pada hari tersebut, tanpa memandang status pembayaran. Semua tanggal memakai waktu Jakarta.
- Setiap cabang mengatur kolom, rumus, dan kantong secara dinamis. Nominal tetap dihitung setiap hari, hasil negatif tidak dibawa ke hari berikutnya, dan total bulanan merupakan jumlah hasil harian. Hasil setiap kolom dibulatkan ke rupiah terdekat; kantong hanya mengelompokkan kolom dan satu kolom tidak boleh berada pada beberapa kantong.
- Perubahan konfigurasi menghitung ulang seluruh bulan kalender berjalan, mulai tanggal 1. Konfigurasi bulan sebelumnya yang penutupannya tertunda dipertahankan terpisah; tutup buku menyimpan snapshot yang tidak berubah. Alokasi dan pengeluaran aktual tetap terpisah.
- Hilangkan pilihan semua cabang di seluruh aplikasi dan gunakan konteks satu cabang untuk tampilan/data yang relevan. **Pengecualian: check-in karyawan tetap satu aksi tanpa memilih cabang dan tetap mencatat seluruh cabang yang terkait.** Akses cabang tetap ditegakkan di API.
- WO yang belum `DONE` tidak boleh ditetapkan `HUTANG`/`LUNAS`; penyelesaian dapat sekaligus menetapkan `LUNAS`. Pembatalan pelunasan pada periode terbuka membatalkan pemasukan sebelumnya; pelunasan ulang memakai tanggal baru. Penyesuaian harus menjaga arsip tertutup dan mendukung pelunasan piutang lintas bulan.

Commit rencana: `5a80b5d` — rencana alokasi harian dan konteks cabang. Implementasi: `f006265` — alokasi harian dan konteks cabang.

Commit sebelumnya: `aad7772` — snapshot tutup buku, retry transaksi, permission, dan PWA.

## Lanjutan — 21 November 2026

- Tutup buku baru menyimpan snapshot setiap pekerjaan dan menampilkan jumlah/nilai status pembayaran serta hutang saat ditutup, dengan jumlah yang sudah dilunasi sebagai keadaan terkini. Arsip versi lama tidak memiliki snapshot pekerjaan lengkap dan tidak direkonstruksi.
- Pembuatan pemasukan/pengeluaran non-WO mendukung `Idempotency-Key`; kunci dan hash dicatat atomik bersama transaksi dan audit. UI menyimpan kunci retry di browser hingga berhasil, maksimal tujuh hari. WO memakai pola retry yang sama; pemilihan ulang file mungkin diperlukan setelah refresh.
- Manifest PWA menyertakan ikon Android, maskable, dan Apple touch. Saat perangkat offline, UI menampilkan kondisi koneksi dan menolak perubahan; data hanya tersedia jika masih berada di memori, tidak ada antrean transaksi offline.
- Migrasi `0018` dan `0019` diterapkan pada D1 lokal; pemeriksaan foreign key tidak menemukan pelanggaran. Migrasi database lain, perilaku runtime, instalasi PWA, dan perangkat belum diverifikasi. Typecheck API/web/shared lulus.

Commit sebelumnya: `06bd729` — penguatan sesi, akses, keandalan pembuatan WO, dan pembaruan UI. Perubahan tersebut baru diverifikasi dengan typecheck dan inspeksi route, belum runtime.

## Lanjutan setelah commit `06bd729`

- CRUD permission telah ditambahkan. Kode permission sistem tidak dapat diubah atau dihapus, tetapi keterangannya dapat diedit; permission tambahan dapat dikelola admin dan baru memengaruhi akses setelah dipakai fitur. Mutasi dan audit memakai batch D1. Perilaku UI/API belum diuji runtime.
- Migrasi `0017` diterapkan di D1 lokal. Tutup buku baru menyimpan nama cabang, detail client/kendaraan transaksi, dan status pembayaran pekerjaan saat penutupan dalam batch. Untuk 4 arsip lama, detail client/kendaraan dan cabang disalin dari data saat migrasi serta ditandai sebagai arsip lama; keadaan historis asli dan status pembayaran saat penutupan tidak dapat direkonstruksi. Pemeriksaan foreign key lokal tidak menemukan pelanggaran.
- Kunci idempotensi pembuatan WO disimpan di browser selama maksimal tujuh hari untuk percobaan ulang dengan data dan foto yang sama, termasuk setelah refresh. Pengguna harus memilih ulang foto yang sama; jika penyimpanan browser atau hasil kompresi berubah, perlindungan ini memiliki batas. Proses pembersihan berkala foto tanpa referensi belum tersedia.
- Tampilan memperbarui data sesi saat kembali terlihat dan setiap 60 detik; API tetap menggunakan akses terkini pada setiap request. Perubahan ini perlu diuji pada browser dan beberapa perangkat.
- Verifikasi perubahan baru dibatasi pada typecheck dan inspeksi route; test API, alur keuangan end-to-end, browser, perangkat, dan lingkungan produksi belum diverifikasi. Hasil test lama bukan hasil untuk perubahan terkini.

## Keputusan produk — 20 November 2026

- Data client dapat dicari dan dilihat semua cabang; perubahan hanya untuk user yang berizin.
- Admin dapat membuat, melihat, mengubah, dan menghapus definisi permission melalui aplikasi. Permission yang digunakan langsung oleh kode memerlukan perlindungan agar perubahan tidak merusak pemeriksaan akses; permission baru memerlukan integrasi ke fitur sebelum dapat membatasi perilakunya.
- Perangkat sasaran adalah Android dan iOS. Pengguna memilih tetap menggunakan PWA agar distribusi internal mudah. Lokasi dikirim saat check-in dan aplikasi terlihat; pemantauan menampilkan waktu lokasi terakhir. Pelacakan berhenti saat aplikasi di background, sesuai kompromi yang dipilih karena standar Geolocation membatasi pembaruan ke dokumen aktif yang terlihat. Perilaku aktual tetap perlu diuji pada perangkat.
- Data yang masuk tutup buku harus tetap terkunci. Piutang tetap dapat dilunasi pada bulan berikutnya; transaksi pelunasan dicatat pada bulan pelunasan tanpa mengubah arsip sebelumnya. Snapshot detail client dan kendaraan disimpan untuk tutup buku baru; arsip lama menggunakan salinan saat migrasi dengan penanda keterbatasan.

## Pekerjaan berjalan — 20 November 2026

- Sesi login baru memiliki identitas per perangkat dalam `auth_sessions`; logout mencabut sesi tersebut, sedangkan sandi yang berubah tetap membatalkan seluruh token lama melalui versi akun. Token yang diterbitkan sebelum migrasi sesi harus login ulang. Middleware mengambil role, permission, dan cabang terkini untuk setiap request; state UI diperbarui saat refresh sesi. Penghapusan akun/sesi dan token kedaluwarsa tetap perlu diverifikasi runtime.
- Form login menyediakan pilihan tetap masuk. Pembuatan dan perubahan user, relasi cabang dan permission, serta audit dicatat dalam batch D1. Pembuatan WO menerima `Idempotency-Key` UUID opsional; replay identik mengembalikan hasil awal dan payload berbeda ditolak. Foto JPEG/PNG/WebP dibatasi 10 MB.
- Migrasi aditif `0015` dan `0016` diterapkan ke D1 lokal. Database lain, runtime Cloudflare, browser, dan perangkat belum diverifikasi. Fixture test sesi dan tutup buku telah diubah, namun test suite belum dijalankan setelah perubahan terbaru.
- Role buatan sendiri dapat diubah nama/keterangannya atau dihapus jika tidak dipakai user; role bawaan dilindungi. Permission role tetap dapat diatur melalui sheet yang sama.
- API edit client kini memerlukan `wo-assign` atau `cms-manage_access`, sesuai UI. Pencarian dan detail client tersedia untuk seluruh user terautentikasi sesuai keputusan produk.
- CORS menggunakan daftar `ALLOWED_ORIGINS` (dipisahkan koma); default hanya `http://localhost:5173`. Login dibatasi 30 request per IP per 15 menit menggunakan tabel pembatas yang sudah ada, termasuk login berhasil. Tanpa header IP Cloudflare, request berbagi satu batas.
- Pembuatan role bersama permission dan penggantian permission memakai batch D1. Pembuatan WO menyiapkan foto sebelum batch WO, metadata foto, pemasukan, dan audit; kegagalan upload sebelum batch tidak membuat WO. Saat batch gagal, foto dibersihkan jika query memastikan tidak ada metadata yang tersimpan; jika status database tidak dapat dipastikan, objek dipertahankan dan pembersihan berkala belum tersedia. Retry dengan kunci yang sama didukung selama draft masih terbuka.
- Perubahan di atas baru diverifikasi dengan typecheck API, web dan shared serta inspeksi route Hono CLI; belum diverifikasi runtime. Pengujian keuangan end-to-end, konfigurasi environment produksi, dan item lain dalam temuan di bawah masih terbuka.

Catatan handoff berdasarkan pembacaan source code terhadap `PRD.md`. Status di bawah membedakan implementasi yang ada, kesenjangan yang ditemukan melalui inspeksi statis, dan verifikasi yang pernah dilakukan; keberadaan kode tidak menjamin perilaku runtime sudah benar. Pembaruan terakhir: 19 November 2026.

## Ringkasan

- Aplikasi memiliki alur dasar autentikasi, work order, keuangan/piutang, tutup buku, absensi, dan pengaturan. Sejumlah area masih parsial atau memerlukan penguatan akses dan verifikasi.
- Otorisasi work order dan foto telah diperkuat di source; verifikasi runtime negatif masih diperlukan. Beranda, absensi multi-cabang, pelacakan lokasi, detail cabang, pembuatan laporan dengan status pembayaran, dan pencatatan pemasukan non-WO telah diimplementasikan; alur baru perlu diverifikasi end-to-end. Chart dan beberapa fitur kontrol sistem masih belum lengkap.
- Paket perubahan terbaru melengkapi grafik dashboard admin dan mendukung login dengan username, email, atau nomor HP. Paket sebelumnya menjadwalkan tutup buku otomatis per cabang, menambahkan grafik kas periode berjalan, serta memecah halaman Keuangan menjadi komponen yang lebih kecil.

## Struktur dan data

- Monorepo pnpm: `apps/api` (Cloudflare Workers, Hono, Drizzle/D1), `apps/web` (React, Vite, Tailwind, TanStack Query), dan `packages/shared` (permission, schema, dan tipe bersama).
- Schema `apps/api/src/db/schema.ts` mencakup cabang, client, user/role/permission, work order dan foto, transaksi, pengaturan, tutup buku, absensi, log lokasi, audit log, tantangan verifikasi ganti sandi, dan pembatasan pemulihan sandi. Migrasi `0008`–`0019` telah diterapkan pada D1 lokal, database lain belum diperiksa.
- `apps/api/src/db/seed.sql` memakai `INSERT OR IGNORE` untuk role, permission, data awal, dan setting sistem; `seed-demo.sql` menyediakan data demo. Data demo tidak membuat arsip tutup buku historis.
- File akses lokasi R2/D1 ada di `apps/api/src/lib/storage.ts`. `apps/api/wrangler.toml` berisi konfigurasi Worker dan database; JWT secret development dipindahkan ke `.dev.vars` lokal yang tidak masuk Git. Kesiapan binding/secrets produksi belum diverifikasi di sini.

## Implementasi saat ini

### Autentikasi dan akses

- `apps/api/src/routes/auth.ts` menyediakan login, refresh, logout, dan `/me`. Access token berlaku 15 menit; refresh token memakai cookie HttpOnly dengan durasi 1 atau 30 hari sesuai `rememberMe`. Sesi menggabungkan permission role dan permission langsung serta daftar cabang.
- Halaman `/change-password` meminta kode melalui email akun yang diatur admin. Kode berlaku 10 menit, jeda pengiriman ulang 60 detik, maksimal lima percobaan, hash kode disimpan dengan HMAC, dan kode dibatalkan secara efektif saat email atau sandi berubah. Penyimpanan sandi dan penggunaan kode dilakukan dalam batch D1; perubahan sandi oleh user atau admin menaikkan versi sesi sehingga token lama ditolak. Access middleware membaca versi dan status akun dari database pada setiap request terautentikasi.
- Halaman login menautkan `/forgot-password` untuk pemulihan melalui email dan kode verifikasi. Permintaan mengembalikan respons yang sama untuk email yang tidak ditemukan atau dipakai lebih dari satu akun aktif; pengiriman hanya dilakukan untuk satu akun aktif yang cocok. Endpoint publik dibatasi per IP dan perubahan sandi membatalkan token lama. Migrasi `0013` dan 3 test pemulihan telah dijalankan secara lokal; alur baru belum diuji end-to-end melalui UI dan email.
- Pengiriman email memakai kontrak `EmailSender`, factory, dan adapter Resend terpisah; cara menambahkan provider serta konfigurasi `EMAIL_PROVIDER`, `EMAIL_FROM`, dan `RESEND_API_KEY` dijelaskan di `apps/api/EMAIL.md`. Konfigurasi lokal tersedia; Resend menerima email uji (HTTP 200) dan pengguna mengonfirmasi email masuk. Pengiriman kode dari UI belum dikonfirmasi. Email diisi admin dan kepemilikannya dibuktikan ketika pengguna memasukkan kode; belum ada verifikasi email terpisah.
- Web menyimpan access token dalam Zustand dan melakukan refresh melalui Axios. Login menerima username, email terdaftar (tanpa membedakan huruf besar/kecil), atau nomor HP persis seperti yang tersimpan. Username yang cocok persis diprioritaskan; email/nomor yang dipakai lebih dari satu akun tidak dapat dipakai masuk. Form menyediakan pilihan `rememberMe` untuk durasi sesi 1 atau 30 hari.
- Super admin diperlakukan khusus oleh pemeriksaan permission. Permission yang tersedia didefinisikan di `packages/shared/src/permissions.ts`.
- Guard frontend memeriksa autentikasi dan permission sebelum me-mount halaman pengaturan, Keuangan, tab Piutang/Tutup Buku, dan detail buku; pengguna tanpa izin melihat halaman akses ditolak. Detail WO tetap diperiksa berdasarkan data dan cakupan akses di API.

### Pekerjaan dan client

- API dan web menyediakan daftar/detail WO, pencarian dan filter, pembuatan self-report atau penugasan, terima/tolak, penugasan ulang, penyelesaian, foto, perubahan pembayaran, dan pembaruan pembayaran massal. Self-report dan penyelesaian memerlukan foto after; harga dan status pembayaran memiliki pemeriksaan permission pada jalur tertentu.
- Pencarian daftar WO mencakup nama client, showroom, pelaksana, plat nomor, dan info kendaraan, tetap mengikuti cakupan akses dan pagination yang berlaku.
- Status pembayaran dapat dipilih saat membuat self-report sesuai permission `wo-status_hutang` dan `wo-status_lunas`; Lunas membuat transaksi pemasukan dalam batch D1 bersama WO.
- Pemilih status pembayaran pada form buat/edit memakai segmented radio sesuai permission. Pemilih karyawan pada penugasan dan penugasan ulang menampilkan anggota cabang aktif beserta status sudah/belum check-in; jeda tetap dianggap sudah check-in. `GET /api/branches/:id/members` memerlukan `wo-assign` dan cakupan cabang, serta menyertakan `isCheckedIn`.
- Kartu tugas ber-CTA di beranda karyawan memakai komponen item daftar WO yang sama; nama pelaksana disembunyikan ketika penerimanya adalah user saat ini. Indikator field dan foto wajib menggunakan teks merah `wajib`; petunjuk foto after di bagian atas form dihapus, tetapi validasi foto tetap berlaku.
- Foto diunggah melalui storage provider dan dibuka dengan request terautentikasi. Lihat bagian temuan akses di bawah untuk batas pemeriksaan yang belum lengkap.
- API client memiliki list/create/update/delete dan detail. Halaman `/clients` dapat dibuka dari profil dan menyediakan pencarian nama/showroom/nomor HP dengan debounce, query URL, pagination, serta pembuatan client; nama client pada kartu dan detail pekerjaan serta kelompok piutang menaut ke `/clients/:id`. Detail client menampilkan data dan riwayat WO melalui filter `clientId`. Riwayat mengikuti cakupan cabang, kepemilikan/team, dan izin melihat harga yang sama dengan daftar WO. Di UI, pengubahan data tersedia untuk pemilik `wo-assign` atau `cms-manage_access`, sedangkan tombol hapus memerlukan `cms-manage_access` dan konfirmasi; API menolak penghapusan client yang dirujuk WO. Endpoint list/detail/create client memerlukan autentikasi; update memerlukan `wo-assign` atau `cms-manage_access`. Pembuatan client juga tetap tersedia inline pada form WO.
- List/detail WO dan foto dibatasi berdasarkan cabang serta kepemilikan (dibuat atau ditugaskan kepada user), kecuali user memiliki `wo-view_all` atau `wo-assign`. Pembuatan memvalidasi cakupan cabang dan karyawan penerima yang aktif di cabang tersebut. Edit data kerja dibatasi kepada pemilik/pembuat atau pemilik `wo-assign`; perubahan harga/pembayaran tetap memerlukan permission terkait. Hanya penerima yang dapat menyelesaikan WO `DOING`; status `DONE` tidak dapat diubah. Aksi terima/tolak digunakan untuk transisi dari `PENDING`.
- Migrasi permission secara aditif memberikan `wo-view_all` kepada role/user yang sudah memiliki `wo-assign`, `exp-view_all`, atau izin finansial WO tertentu, untuk mempertahankan akses detail yang sebelumnya tersedia. Permission terkini dibaca ulang pada setiap request terautentikasi.

### Keuangan, piutang, dan tutup buku

- API `expenses` memiliki list, feed, pembuatan transaksi, ringkasan kas, dan upload struk. Pembayaran WO lunas menyinkronkan pemasukan. Halaman Keuangan menyediakan form terpisah untuk pengeluaran dan pemasukan non-WO; pemasukan mencatat cabang, judul, nominal, tanggal, dan catatan opsional melalui `POST /api/expenses` dengan tipe `INCOME`. Keduanya memerlukan `exp-create`; transaksi pada bulan yang sudah ditutup ditolak oleh API.
- Feed Keuangan menggabungkan transaksi kas dengan WO selesai berstatus Hutang/N/A, diurutkan kronologis. Hutang/N/A bukan pemasukan kas. Filter cabang, jenis, dan tanggal tersimpan dalam URL; ringkasan kas dan feed default memakai tanggal 1 sampai hari ini dalam waktu Jakarta.
- Tab Piutang mengelompokkan piutang berdasarkan client, mendukung pagination serta pelunasan satuan/massal. Kartu Keuangan menampilkan total Hutang/N/A yang masih terbuka dari semua periode, mengikuti cakupan cabang dan izin melihat harga.
- Label kartu beranda dan Keuangan sekarang `Piutang`; nominalnya tetap mencakup WO dengan status Hutang dan N/A, tanpa perubahan perhitungan.
- Tutup buku tersedia di tab `/expenses?tab=closings`: preview dan riwayat per cabang, dengan guard dan batch D1 untuk snapshot serta pengaitan WO/transaksi. Detail ada di `/closings/:id`; pemilih periode di Keuangan menampilkan arsip yang tersedia.
- Cron Worker dijadwalkan setiap hari pukul 00.00 WIB. Pada awal bulan ia membuat rekap bulan sebelumnya; periode sejak migrasi aktivasi yang terlewat serta cabang yang gagal akan dicoba kembali setiap hari dalam urutan periode. Pekerjaan selesai tanpa tanggal selesai menghalangi penutupan cabang tersebut dan status masalah ditampilkan di tab Tutup buku. Tidak ada backfill periode sebelum bulan aktivasi. API manual `POST /api/closings` dihapus, dan API `GET /api/closings/issues` menyediakan status tertunda sesuai cakupan cabang. Sistem menggunakan identitas internal nonaktif untuk foreign key rekap lama, sementara audit log mencatat aktor sistem tanpa user. Index unik mencegah duplikasi cabang/periode.
- Tab Tutup buku menampilkan periode berjalan, grafik dan rincian kas per rentang tujuh hari, serta total pemasukan, pengeluaran dan kas bersih dari tanggal 1 hingga hari ini waktu Jakarta. Riwayat tetap tersedia; pemilih cabang ditempatkan di atas daftar riwayat dan juga menentukan cakupan ringkasan. `GET /api/expenses/cash-flow/current` mengagregasi transaksi berdasarkan tanggal Jakarta dan mengikuti permission laporan serta cakupan cabang. Piutang tidak dihitung sebagai kas.
- Grafik arus kas menggunakan komponen Chart shadcn dengan Recharts. Halaman Keuangan dipecah menjadi panel transaksi, ringkasan kas, daftar, dan item transaksi; filter URL, hak akses, navigasi dan aksi tetap mengikuti alur sebelumnya.
- API `GET /api/closings/:id/transactions` dan detail buku menampilkan pemasukan/pengeluaran dengan `closingId` yang sesuai, dikelompokkan per tanggal dan diurutkan berdasarkan tanggal transaksi, waktu pencatatan, dan ID. Nama client/kendaraan transaksi dan status pembayaran pekerjaan disimpan saat penutupan untuk arsip baru; arsip lama memiliki keterbatasan yang ditandai di UI.
- Detail buku menampilkan periode, cabang, snapshot total, kategori pengeluaran, dan transaksi yang tersedia. Grafik status pembayaran dan hutang saat penutupan tidak ditampilkan karena snapshot historisnya belum tersedia.
- `useUpdateWorkOrderMutation` saat ini menginvalidasi cache `expenses/profit` dan `expenses/feed` setelah perubahan WO. Catatan lama yang menyebut kedua cache tersebut belum diinvalidasi tidak berlaku untuk kode saat ini.

### Absensi, lokasi, dashboard, dan pengaturan

- UI karyawan dan API menyediakan check-in, jeda/lanjut, serta check-out. Check-in membuat absensi untuk seluruh cabang dalam sesi user, dan jeda/checkout memperbarui semua absensi aktif. Lokasi dicatat untuk tiap cabang tersebut. `LocationTracker` meminta izin geolocation browser dan mengirim titik selama status `CHECKED_IN` dan aplikasi terlihat; interval memakai setting cabang dari salah satu absensi aktif `tracking_interval_minutes` (default 5 menit, minimum 30 detik). Pelacakan berhenti saat jeda/checkout, logout, atau tab tersembunyi; UI menampilkan kondisi izin, GPS, dan koneksi.
- API lokasi menerima koordinat valid dan hanya menyimpan ketika check-in masih aktif. `GET /api/locations` mengembalikan absensi terakhir per karyawan/cabang beserta lokasi terakhir dengan pagination; `GET /api/locations/users/:id/history?date=YYYY-MM-DD` mengembalikan titik per tanggal Jakarta dengan pagination. Keduanya memerlukan `location-view` dan dibatasi cakupan cabang. Migrasi memberikan permission baru kepada owner dan role/user yang memiliki `branch-view_all`.
- Halaman `/locations` dan navigasinya memerlukan `location-view`. Peta Leaflet/OpenStreetMap menampilkan posisi terakhir karyawan yang check-in/jeda; daftar juga menampilkan check-out. Bottom sheet riwayat menampilkan titik dan garis penghubung per tanggal; garis tersebut bukan rekonstruksi pasti rute perjalanan. Peta hanya menampilkan titik yang telah dimuat, dan tile peta memerlukan jaringan.
- Kontainer peta memiliki stacking context terpisah agar lapisan Leaflet tidak menutupi drawer riwayat; perilakunya masih perlu diperiksa langsung di browser.
- Beranda admin menampilkan kas dan piutang, pekerjaan ditolak, aksi cepat, serta grafik shadcn untuk pemasukan/pengeluaran, pekerjaan selesai per tanggal, dan jumlah pekerjaan selesai per pelaksana (maksimal 10). Rentang grafik adalah tanggal 1 sampai hari ini waktu Jakarta; cakupan cabang mengikuti filter dan permission. `GET /api/work-orders/summary/dashboard` memerlukan `report-view_profit`, membatasi WO berdasarkan cakupan cabang dan kepemilikan/team, serta menyembunyikan peringkat pelaksana bagi user tanpa akses team. Beranda karyawan menampilkan absensi, tugas, dan pekerjaan terakhir; angka selesai memakai `GET /api/work-orders/summary/me`.
- Web memiliki halaman profil, CMS, cabang, user, role, permission, dan audit log. API RBAC menyediakan pengelolaan role dan permission, termasuk perlindungan kode permission sistem.
- Halaman `/settings/branches/:id` menggantikan sheet edit cabang: nama dapat diubah, cabang dapat dihapus melalui konfirmasi, dan daftar semua user memiliki switch untuk mengatur relasi dengan cabang. Pembaruan relasi memakai endpoint user yang mengganti daftar `branchIds` dan dicatat di audit log; akses API memakai relasi terkini; tampilan sesi diperbarui saat refresh token. Pembaruan bersamaan terhadap cabang user yang sama belum diverifikasi.
- `apps/web/vite.config.ts` mengonfigurasi `vite-plugin-pwa` dan manifest. Kemampuan install/offline pada perangkat belum diverifikasi dalam audit ini.

## Temuan yang perlu ditangani

1. **Verifikasi WO dan pembayaran.** Uji otorisasi lintas cabang dan role, pencarian, penugasan, penyelesaian, serta self-report dengan masing-masing permission pembayaran; pastikan transaksi Lunas hanya tercatat sekali dan angka keuangan diperbarui. Uji juga error unggah foto dan perubahan bersamaan.
2. **Verifikasi lokasi dan absensi.** Uji check-in beberapa cabang, jeda/lanjut/checkout, lokasi dan riwayat masing-masing cabang, hak akses, permission browser, GPS, tab tersembunyi, koneksi, serta pagination pada perangkat. Interval tracking saat ini memakai setting dari salah satu absensi aktif; perilaku untuk setting yang berbeda antar-cabang memerlukan keputusan dan verifikasi.
3. **Verifikasi detail cabang dan keuangan.** Uji switch user, kondisi error dan perubahan bersamaan, sinkronisasi tampilan setelah relasi berubah, serta alur pembayaran, penutupan dan pelunasan setelah tutup buku. Audit database lain sebelum menerapkan migrasi permission.
4. **Fitur belum lengkap.** CRUD definisi permission telah ditambahkan dan memerlukan verifikasi runtime. Halaman client dan riwayatnya juga perlu verifikasi runtime untuk pencarian, pagination, izin, dan client yang tidak dapat dihapus karena dipakai pekerjaan.
5. **Verifikasi ganti sandi.** Isi email user dan verifikasi alur ganti sandi dari UI hingga email masuk dan login kembali pada database lokal. Uji database terisolasi mencakup batas percobaan, kedaluwarsa, pengiriman ulang, perubahan email/sandi, pembatalan token, dan error provider; database selain lokal belum dimigrasi.

## Verifikasi dan batasannya

- Migrasi `0014` diterapkan pada D1 lokal tanpa mengubah jumlah relasi rekap (34 pekerjaan, 38 transaksi) dan tanpa pelanggaran foreign key. Cron dan migrasi belum diterapkan atau diverifikasi di database/Worker selain lokal. Implementasi scheduler diuji dengan SQLite terisolasi, belum diuji pada Cron Cloudflare yang dideploy.
- Typecheck API, web, dan shared lulus; 55 test API lulus, termasuk pengujian login dengan identitas berbeda dan duplikat, agregasi dashboard, batas akses, scheduler, dan agregasi kas. Hono CLI berhasil membaca daftar route. Tampilan dan interaksi dashboard belum diverifikasi di browser.
- Test ganti dan pemulihan sandi memakai SQLite in-memory dan pengirim email tiruan; pengiriman Resend diuji terpisah. Coverage aktual terhadap target PRD >95% belum diukur.
- Perubahan terbaru pada filter Keuangan, pemilih arsip, dan transaksi buku tertutup belum diverifikasi langsung melalui API atau browser menurut catatan sesi implementasi. Alur keuangan lintas pembayaran, penutupan, dan pelunasan setelah tutup buku masih perlu verifikasi runtime.
- Aturan repository melarang menjalankan dev server dan build oleh agen. Pada permintaan eksplisit pengguna, test API dijalankan tanpa dev server; pengujian langsung melalui browser atau perangkat belum dilakukan.
- Navigasi client dari profil, kartu/detail pekerjaan, dan piutang belum diverifikasi langsung di browser; alur kembali dan pemilihan massal perlu diperiksa saat pengujian runtime.
