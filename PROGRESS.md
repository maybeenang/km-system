# PROGRESS.md — bengkel-erp

Catatan handoff berdasarkan pembacaan source code terhadap `PRD.md`. Status di bawah membedakan implementasi yang ada, kesenjangan yang ditemukan melalui inspeksi statis, dan verifikasi yang pernah dilakukan; keberadaan kode tidak menjamin perilaku runtime sudah benar. Audit source terakhir: 18 November 2026.

## Ringkasan

- Aplikasi memiliki alur dasar autentikasi, work order, keuangan/piutang, tutup buku, absensi, dan pengaturan. Sejumlah area masih parsial atau memerlukan penguatan akses dan verifikasi.
- Otorisasi work order dan foto telah diperkuat di source; verifikasi runtime negatif masih diperlukan. Perhitungan periode beranda telah diperbaiki; pelacakan lokasi end-to-end, pemasukan non-WO di web, chart, dan beberapa fitur kontrol sistem masih perlu ditangani.
- Commit terkini: `fix: align dashboard metrics with current period`, memperbaiki periode dan angka beranda serta menambahkan piutang. Commit sebelumnya menambahkan guard permission frontend dan penguatan akses work order/foto.

## Struktur dan data

- Monorepo pnpm: `apps/api` (Cloudflare Workers, Hono, Drizzle/D1), `apps/web` (React, Vite, Tailwind, TanStack Query), dan `packages/shared` (permission, schema, dan tipe bersama).
- Schema `apps/api/src/db/schema.ts` mencakup cabang, client, user/role/permission, work order dan foto, transaksi, pengaturan, tutup buku, absensi, log lokasi, dan audit log. Migrasi terakhir `0008_work_order_view_permission.sql` menambahkan permission `wo-view_all` dan telah diterapkan pada D1 lokal; database lain belum diperiksa.
- `apps/api/src/db/seed.sql` memakai `INSERT OR IGNORE` untuk role, permission, data awal, dan setting sistem; `seed-demo.sql` menyediakan data demo. Data demo tidak membuat arsip tutup buku historis.
- File akses lokasi R2/D1 ada di `apps/api/src/lib/storage.ts`. `apps/api/wrangler.toml` berisi konfigurasi lokal dan secret development; kesiapan binding/secrets produksi belum diverifikasi di sini.

## Implementasi saat ini

### Autentikasi dan akses

- `apps/api/src/routes/auth.ts` menyediakan login, refresh, logout, dan `/me`. Access token berlaku 15 menit; refresh token memakai cookie HttpOnly dengan durasi 1 atau 30 hari sesuai `rememberMe`. Sesi menggabungkan permission role dan permission langsung serta daftar cabang.
- Web menyimpan access token dalam Zustand dan melakukan refresh melalui Axios. Backend login saat ini mencari **username**, meskipun label web menyebut email/username/nomor HP; form selalu mengirim `rememberMe: true` tanpa pilihan pengguna.
- Super admin diperlakukan khusus oleh pemeriksaan permission. Permission yang tersedia didefinisikan di `packages/shared/src/permissions.ts`.
- Guard frontend memeriksa autentikasi dan permission sebelum me-mount halaman pengaturan, Keuangan, tab Piutang/Tutup Buku, dan detail buku; pengguna tanpa izin melihat halaman akses ditolak. Detail WO tetap diperiksa berdasarkan data dan cakupan akses di API.

### Pekerjaan dan client

- API dan web menyediakan daftar/detail WO, pencarian dan filter, pembuatan self-report atau penugasan, terima/tolak, penugasan ulang, penyelesaian, foto, perubahan pembayaran, dan pembaruan pembayaran massal. Self-report dan penyelesaian memerlukan foto after; harga dan status pembayaran memiliki pemeriksaan permission pada jalur tertentu.
- Foto diunggah melalui storage provider dan dibuka dengan request terautentikasi. Lihat bagian temuan akses di bawah untuk batas pemeriksaan yang belum lengkap.
- API client memiliki list/create/update/delete; pembuatan client tersedia inline pada form WO. Belum ada halaman `/clients` dan halaman riwayat client tersendiri di router web.
- List/detail WO dan foto dibatasi berdasarkan cabang serta kepemilikan (dibuat atau ditugaskan kepada user), kecuali user memiliki `wo-view_all` atau `wo-assign`. Pembuatan memvalidasi cakupan cabang dan karyawan penerima yang aktif di cabang tersebut. Edit data kerja dibatasi kepada pemilik/pembuat atau pemilik `wo-assign`; perubahan harga/pembayaran tetap memerlukan permission terkait. Hanya penerima yang dapat menyelesaikan WO `DOING`; status `DONE` tidak dapat diubah. Aksi terima/tolak digunakan untuk transisi dari `PENDING`.
- Migrasi permission secara aditif memberikan `wo-view_all` kepada role/user yang sudah memiliki `wo-assign`, `exp-view_all`, atau izin finansial WO tertentu, untuk mempertahankan akses detail yang sebelumnya tersedia. Perubahan permission pada token yang sudah terbit berlaku setelah refresh sesi atau login ulang.

### Keuangan, piutang, dan tutup buku

- API `expenses` memiliki list, feed, pembuatan transaksi, ringkasan kas, dan upload struk. Pembayaran WO lunas menyinkronkan pemasukan. API menerima `INCOME` maupun `EXPENSE`, tetapi form web `CreateExpenseSheet` selalu mengirim `EXPENSE`: pemasukan non-WO belum memiliki alur UI.
- Feed Keuangan menggabungkan transaksi kas dengan WO selesai berstatus Hutang/N/A, diurutkan kronologis. Hutang/N/A bukan pemasukan kas. Filter cabang, jenis, dan tanggal tersimpan dalam URL; ringkasan kas dan feed default memakai tanggal 1 sampai hari ini dalam waktu Jakarta.
- Tab Piutang mengelompokkan piutang berdasarkan client, mendukung pagination serta pelunasan satuan/massal. Kartu Keuangan menampilkan total Hutang/N/A yang masih terbuka dari semua periode, mengikuti cakupan cabang dan izin melihat harga.
- Tutup buku tersedia di tab `/expenses?tab=closings`: preview dan penutupan bulanan per cabang, dengan guard dan batch D1 untuk snapshot serta pengaitan WO/transaksi. Hanya bulan Jakarta yang sudah berakhir dapat ditutup. Detail ada di `/closings/:id`; pemilih periode di Keuangan menampilkan arsip yang tersedia.
- API `GET /api/closings/:id/transactions` dan detail buku menampilkan pemasukan/pengeluaran dengan `closingId` yang sesuai, dikelompokkan per tanggal dan diurutkan berdasarkan tanggal transaksi, waktu pencatatan, dan ID. Nama client/kendaraan terkait dibaca dari data saat ini; status pembayaran historis tidak disimpan sebagai snapshot.
- `useUpdateWorkOrderMutation` saat ini menginvalidasi cache `expenses/profit` dan `expenses/feed` setelah perubahan WO. Catatan lama yang menyebut kedua cache tersebut belum diinvalidasi tidak berlaku untuk kode saat ini.

### Absensi, lokasi, dashboard, dan pengaturan

- UI karyawan dan API menyediakan check-in, jeda/lanjut, serta check-out. API dapat menyimpan lokasi selama status `CHECKED_IN` dan mengembalikan lokasi terakhir karyawan aktif/jeda dalam cakupan cabang.
- Belum ditemukan pengambilan atau pengiriman geolocation dari web. UI tetap menyebut pelacakan aktif saat check-in; route `/locations` belum terdaftar walaupun ada navigasi menuju route itu. Endpoint lokasi saat ini mengembalikan titik terakhir, belum menyediakan riwayat rute untuk peta.
- Beranda admin menampilkan rentang tanggal 1 sampai hari ini waktu Jakarta, kas, serta piutang/N/A terbuka dari semua periode sesuai izin dan cakupan cabang; juga menampilkan pekerjaan ditolak dan aksi cepat. Pemilih cabang ditampilkan hanya jika tersedia lebih dari satu cabang. Beranda karyawan menampilkan absensi, tugas, dan pekerjaan terakhir. Angka selesai bulan ini memakai `GET /api/work-orders/summary/me`, yang menghitung seluruh WO `DONE` milik penerima berdasarkan `completedAt` dan cakupan cabang, tanpa bergantung pada pagination. Chart pemasukan/pengeluaran, tren pekerjaan, dan performa karyawan sesuai PRD belum ditemukan.
- Web memiliki halaman profil, CMS, cabang, user, role, permission, dan audit log. API RBAC menyediakan daftar role/permission, tambah role, serta ubah permission role; CRUD role/permission lengkap sesuai PRD belum tersedia. Tombol profil `Ganti sandi` menuju `/change-password`, tetapi route tersebut belum terdaftar.
- `apps/web/vite.config.ts` mengonfigurasi `vite-plugin-pwa` dan manifest. Kemampuan install/offline pada perangkat belum diverifikasi dalam audit ini.

## Temuan yang perlu ditangani

1. **Verifikasi otorisasi WO.** Pembatasan baru pada list/detail/create/update/foto dan status memerlukan pengujian runtime, terutama lintas cabang, role kustom, perubahan penugasan bersamaan, dan alur penyelesaian/pembayaran. Migrasi telah diterapkan lokal, belum pada database lain.
2. **Otorisasi lokasi/absensi.** `GET /api/locations` terautentikasi dan scoped ke cabang, tetapi tidak memakai permission khusus pemantauan. Check-in menerima `branchId` tanpa pemeriksaan keanggotaan cabang yang terlihat pada route/service. Validasi koordinat saat ini hanya memeriksa string tidak kosong.
3. **PRD yang belum lengkap.** Tracking end-to-end dan rute, pemasukan non-WO pada web, chart, login nomor HP, pilihan remember-me, dan CRUD role/permission lengkap masih memerlukan implementasi atau keputusan produk. Pastikan alur akses lokasi sesuai permission dan kapabilitas platform yang dipilih.

## Verifikasi dan batasannya

- Setelah perubahan otorisasi WO, `tsc --noEmit` untuk API, web, dan shared lulus; Hono CLI dapat membaca daftar route. Migrasi `0008` berhasil diterapkan pada D1 lokal dan grant `wo-view_all` untuk role owner/super-admin teramati. Pengujian runtime alur dan akses belum dijalankan.
- File pengujian API mencakup middleware, routes, dan integrasi piutang. Pengujian piutang dan laporan 29 test lulus pernah tercatat pada sesi sebelumnya; itu bukan hasil pengujian ulang pada commit saat ini. Coverage aktual terhadap target PRD >95% belum diukur dalam audit ini.
- Perubahan terbaru pada filter Keuangan, pemilih arsip, dan transaksi buku tertutup belum diverifikasi langsung melalui API atau browser menurut catatan sesi implementasi. Alur keuangan lintas pembayaran, penutupan, dan pelunasan setelah tutup buku masih perlu verifikasi runtime.
- Aturan repository melarang menjalankan dev server dan build oleh agen. Perubahan source diverifikasi dengan typecheck; audit ini hanya mengubah dokumentasi.
