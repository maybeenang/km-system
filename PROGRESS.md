# PROGRESS.md — bengkel-erp

Catatan handoff berdasarkan pembacaan source code terhadap `PRD.md`. Status di bawah membedakan implementasi yang ada, kesenjangan yang ditemukan melalui inspeksi statis, dan verifikasi yang pernah dilakukan; keberadaan kode tidak menjamin perilaku runtime sudah benar. Pembaruan terakhir: 19 November 2026.

## Ringkasan

- Aplikasi memiliki alur dasar autentikasi, work order, keuangan/piutang, tutup buku, absensi, dan pengaturan. Sejumlah area masih parsial atau memerlukan penguatan akses dan verifikasi.
- Otorisasi work order dan foto telah diperkuat di source; verifikasi runtime negatif masih diperlukan. Beranda, absensi multi-cabang, pelacakan lokasi, detail cabang, pembuatan laporan dengan status pembayaran, dan pencatatan pemasukan non-WO telah diimplementasikan; alur baru perlu diverifikasi end-to-end. Chart dan beberapa fitur kontrol sistem masih belum lengkap.
- Paket perubahan terbaru memperbarui pemilih status pembayaran dan karyawan, status check-in anggota cabang, lapisan peta lokasi, dan tampilan detail tutup buku. Paket sebelumnya memindahkan akses daftar client ke profil dan menautkan nama client ke halaman riwayatnya.

## Struktur dan data

- Monorepo pnpm: `apps/api` (Cloudflare Workers, Hono, Drizzle/D1), `apps/web` (React, Vite, Tailwind, TanStack Query), dan `packages/shared` (permission, schema, dan tipe bersama).
- Schema `apps/api/src/db/schema.ts` mencakup cabang, client, user/role/permission, work order dan foto, transaksi, pengaturan, tutup buku, absensi, log lokasi, dan audit log. Migrasi `0008_work_order_view_permission.sql` dan `0009_location_view_permission.sql` menambahkan permission `wo-view_all` dan `location-view`; keduanya telah diterapkan pada D1 lokal, database lain belum diperiksa.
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
- Pencarian daftar WO mencakup nama client, showroom, pelaksana, plat nomor, dan info kendaraan, tetap mengikuti cakupan akses dan pagination yang berlaku.
- Status pembayaran dapat dipilih saat membuat self-report sesuai permission `wo-status_hutang` dan `wo-status_lunas`; Lunas membuat transaksi pemasukan dalam batch D1 bersama WO.
- Pemilih status pembayaran pada form buat/edit memakai segmented radio sesuai permission. Pemilih karyawan pada penugasan dan penugasan ulang menampilkan anggota cabang aktif beserta status sudah/belum check-in; jeda tetap dianggap sudah check-in. `GET /api/branches/:id/members` memerlukan `wo-assign` dan cakupan cabang, serta menyertakan `isCheckedIn`.
- Kartu tugas ber-CTA di beranda karyawan memakai komponen item daftar WO yang sama; nama pelaksana disembunyikan ketika penerimanya adalah user saat ini. Indikator field dan foto wajib menggunakan teks merah `wajib`; petunjuk foto after di bagian atas form dihapus, tetapi validasi foto tetap berlaku.
- Foto diunggah melalui storage provider dan dibuka dengan request terautentikasi. Lihat bagian temuan akses di bawah untuk batas pemeriksaan yang belum lengkap.
- API client memiliki list/create/update/delete dan detail. Halaman `/clients` dapat dibuka dari profil dan menyediakan pencarian nama/showroom/nomor HP dengan debounce, query URL, pagination, serta pembuatan client; nama client pada kartu dan detail pekerjaan serta kelompok piutang menaut ke `/clients/:id`. Detail client menampilkan data dan riwayat WO melalui filter `clientId`. Riwayat mengikuti cakupan cabang, kepemilikan/team, dan izin melihat harga yang sama dengan daftar WO. Di UI, pengubahan data tersedia untuk pemilik `wo-assign` atau `cms-manage_access`, sedangkan tombol hapus memerlukan `cms-manage_access` dan konfirmasi; API menolak penghapusan client yang dirujuk WO. Endpoint list/detail/create/update client saat ini memerlukan autentikasi, tanpa permission khusus tambahan. Pembuatan client juga tetap tersedia inline pada form WO.
- List/detail WO dan foto dibatasi berdasarkan cabang serta kepemilikan (dibuat atau ditugaskan kepada user), kecuali user memiliki `wo-view_all` atau `wo-assign`. Pembuatan memvalidasi cakupan cabang dan karyawan penerima yang aktif di cabang tersebut. Edit data kerja dibatasi kepada pemilik/pembuat atau pemilik `wo-assign`; perubahan harga/pembayaran tetap memerlukan permission terkait. Hanya penerima yang dapat menyelesaikan WO `DOING`; status `DONE` tidak dapat diubah. Aksi terima/tolak digunakan untuk transisi dari `PENDING`.
- Migrasi permission secara aditif memberikan `wo-view_all` kepada role/user yang sudah memiliki `wo-assign`, `exp-view_all`, atau izin finansial WO tertentu, untuk mempertahankan akses detail yang sebelumnya tersedia. Perubahan permission pada token yang sudah terbit berlaku setelah refresh sesi atau login ulang.

### Keuangan, piutang, dan tutup buku

- API `expenses` memiliki list, feed, pembuatan transaksi, ringkasan kas, dan upload struk. Pembayaran WO lunas menyinkronkan pemasukan. Halaman Keuangan menyediakan form terpisah untuk pengeluaran dan pemasukan non-WO; pemasukan mencatat cabang, judul, nominal, tanggal, dan catatan opsional melalui `POST /api/expenses` dengan tipe `INCOME`. Keduanya memerlukan `exp-create`; transaksi pada bulan yang sudah ditutup ditolak oleh API.
- Feed Keuangan menggabungkan transaksi kas dengan WO selesai berstatus Hutang/N/A, diurutkan kronologis. Hutang/N/A bukan pemasukan kas. Filter cabang, jenis, dan tanggal tersimpan dalam URL; ringkasan kas dan feed default memakai tanggal 1 sampai hari ini dalam waktu Jakarta.
- Tab Piutang mengelompokkan piutang berdasarkan client, mendukung pagination serta pelunasan satuan/massal. Kartu Keuangan menampilkan total Hutang/N/A yang masih terbuka dari semua periode, mengikuti cakupan cabang dan izin melihat harga.
- Label kartu beranda dan Keuangan sekarang `Piutang`; nominalnya tetap mencakup WO dengan status Hutang dan N/A, tanpa perubahan perhitungan.
- Tutup buku tersedia di tab `/expenses?tab=closings`: preview dan penutupan bulanan per cabang, dengan guard dan batch D1 untuk snapshot serta pengaitan WO/transaksi. Hanya bulan Jakarta yang sudah berakhir dapat ditutup. Detail ada di `/closings/:id`; pemilih periode di Keuangan menampilkan arsip yang tersedia.
- Tutup buku saat ini masih manual; tidak ada scheduler penutupan bulanan otomatis di source. Migrasi percobaan terkait penutupan otomatis telah dibatalkan dan tidak diterapkan.
- API `GET /api/closings/:id/transactions` dan detail buku menampilkan pemasukan/pengeluaran dengan `closingId` yang sesuai, dikelompokkan per tanggal dan diurutkan berdasarkan tanggal transaksi, waktu pencatatan, dan ID. Nama client/kendaraan terkait dibaca dari data saat ini; status pembayaran historis tidak disimpan sebagai snapshot.
- Detail buku menampilkan periode, cabang, snapshot total, kategori pengeluaran, dan transaksi yang tersedia. Grafik status pembayaran dan hutang saat penutupan tidak ditampilkan karena snapshot historisnya belum tersedia.
- `useUpdateWorkOrderMutation` saat ini menginvalidasi cache `expenses/profit` dan `expenses/feed` setelah perubahan WO. Catatan lama yang menyebut kedua cache tersebut belum diinvalidasi tidak berlaku untuk kode saat ini.

### Absensi, lokasi, dashboard, dan pengaturan

- UI karyawan dan API menyediakan check-in, jeda/lanjut, serta check-out. Check-in membuat absensi untuk seluruh cabang dalam sesi user, dan jeda/checkout memperbarui semua absensi aktif. Lokasi dicatat untuk tiap cabang tersebut. `LocationTracker` meminta izin geolocation browser dan mengirim titik selama status `CHECKED_IN` dan aplikasi terlihat; interval memakai setting cabang dari salah satu absensi aktif `tracking_interval_minutes` (default 5 menit, minimum 30 detik). Pelacakan berhenti saat jeda/checkout, logout, atau tab tersembunyi; UI menampilkan kondisi izin, GPS, dan koneksi.
- API lokasi menerima koordinat valid dan hanya menyimpan ketika check-in masih aktif. `GET /api/locations` mengembalikan absensi terakhir per karyawan/cabang beserta lokasi terakhir dengan pagination; `GET /api/locations/users/:id/history?date=YYYY-MM-DD` mengembalikan titik per tanggal Jakarta dengan pagination. Keduanya memerlukan `location-view` dan dibatasi cakupan cabang. Migrasi memberikan permission baru kepada owner dan role/user yang memiliki `branch-view_all`.
- Halaman `/locations` dan navigasinya memerlukan `location-view`. Peta Leaflet/OpenStreetMap menampilkan posisi terakhir karyawan yang check-in/jeda; daftar juga menampilkan check-out. Bottom sheet riwayat menampilkan titik dan garis penghubung per tanggal; garis tersebut bukan rekonstruksi pasti rute perjalanan. Peta hanya menampilkan titik yang telah dimuat, dan tile peta memerlukan jaringan.
- Kontainer peta memiliki stacking context terpisah agar lapisan Leaflet tidak menutupi drawer riwayat; perilakunya masih perlu diperiksa langsung di browser.
- Beranda admin menampilkan rentang tanggal 1 sampai hari ini waktu Jakarta, kas, serta piutang/N/A terbuka dari semua periode sesuai izin dan cakupan cabang; juga menampilkan pekerjaan ditolak dan aksi cepat. Pemilih cabang ditampilkan hanya jika tersedia lebih dari satu cabang. Beranda karyawan menampilkan absensi, tugas, dan pekerjaan terakhir. Angka selesai bulan ini memakai `GET /api/work-orders/summary/me`, yang menghitung seluruh WO `DONE` milik penerima berdasarkan `completedAt` dan cakupan cabang, tanpa bergantung pada pagination. Chart pemasukan/pengeluaran, tren pekerjaan, dan performa karyawan sesuai PRD belum ditemukan.
- Web memiliki halaman profil, CMS, cabang, user, role, permission, dan audit log. API RBAC menyediakan daftar role/permission, tambah role, serta ubah permission role; CRUD role/permission lengkap sesuai PRD belum tersedia. Tombol profil `Ganti sandi` menuju `/change-password`, tetapi route tersebut belum terdaftar.
- Halaman `/settings/branches/:id` menggantikan sheet edit cabang: nama dapat diubah, cabang dapat dihapus melalui konfirmasi, dan daftar semua user memiliki switch untuk mengatur relasi dengan cabang. Pembaruan relasi memakai endpoint user yang mengganti daftar `branchIds` dan dicatat di audit log; perubahan token aktif berlaku setelah refresh sesi atau login ulang. Pembaruan bersamaan terhadap cabang user yang sama belum diverifikasi.
- `apps/web/vite.config.ts` mengonfigurasi `vite-plugin-pwa` dan manifest. Kemampuan install/offline pada perangkat belum diverifikasi dalam audit ini.

## Temuan yang perlu ditangani

1. **Verifikasi WO dan pembayaran.** Uji otorisasi lintas cabang dan role, pencarian, penugasan, penyelesaian, serta self-report dengan masing-masing permission pembayaran; pastikan transaksi Lunas hanya tercatat sekali dan angka keuangan diperbarui. Uji juga error unggah foto dan perubahan bersamaan.
2. **Verifikasi lokasi dan absensi.** Uji check-in beberapa cabang, jeda/lanjut/checkout, lokasi dan riwayat masing-masing cabang, hak akses, permission browser, GPS, tab tersembunyi, koneksi, serta pagination pada perangkat. Interval tracking saat ini memakai setting dari salah satu absensi aktif; perilaku untuk setting yang berbeda antar-cabang memerlukan keputusan dan verifikasi.
3. **Verifikasi detail cabang dan keuangan.** Uji switch user, kondisi error dan perubahan bersamaan, pembaruan sesi setelah relasi berubah, serta alur pembayaran, penutupan dan pelunasan setelah tutup buku. Audit database lain sebelum menerapkan migrasi permission.
4. **Fitur belum lengkap.** Chart, login nomor HP, pilihan remember-me, ganti sandi, dan CRUD role/permission lengkap masih memerlukan implementasi atau keputusan produk. Penutupan buku saat ini masih dilakukan manual. Halaman client dan riwayatnya juga perlu verifikasi runtime untuk pencarian, pagination, izin, dan client yang tidak dapat dihapus karena dipakai pekerjaan.

## Verifikasi dan batasannya

- Typecheck `tsc --noEmit` untuk API, web, dan shared lulus setelah pembaruan form dan detail tutup buku. Migrasi `0008` dan `0009` berhasil diterapkan pada D1 lokal menurut catatan sesi implementasi; penerapan pada database lain belum diverifikasi. Hono CLI berhasil membaca daftar route; pengujian runtime alur dan akses terbaru belum dijalankan.
- File pengujian API mencakup middleware, routes, dan integrasi piutang. Pengujian piutang dan laporan 29 test lulus pernah tercatat pada sesi sebelumnya; itu bukan hasil pengujian ulang pada commit saat ini. Coverage aktual terhadap target PRD >95% belum diukur dalam audit ini.
- Perubahan terbaru pada filter Keuangan, pemilih arsip, dan transaksi buku tertutup belum diverifikasi langsung melalui API atau browser menurut catatan sesi implementasi. Alur keuangan lintas pembayaran, penutupan, dan pelunasan setelah tutup buku masih perlu verifikasi runtime.
- Aturan repository melarang menjalankan dev server dan build oleh agen. Perubahan terbaru diverifikasi dengan typecheck, tanpa pengujian langsung melalui browser atau perangkat.
- Navigasi client dari profil, kartu/detail pekerjaan, dan piutang belum diverifikasi langsung di browser; alur kembali dan pemilihan massal perlu diperiksa saat pengujian runtime.
