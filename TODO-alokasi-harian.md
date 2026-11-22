# TODO — Alokasi harian dan konteks cabang

Status: **implementasi kode selesai; verifikasi browser masih tertunda**. Checklist kode, migrasi, test API/UI terisolasi, integrasi D1 lokal, dan typecheck sudah diselesaikan. Satu item verifikasi interaksi lewat browser masih terbuka karena alat browser interaktif yang diwajibkan skill tidak tersedia pada sesi ini. Detail bukti dan batasannya ada di `PROGRESS.md`.

## 1. Keputusan dan batasan

- [x] Gunakan zona waktu `Asia/Jakarta` untuk tanggal bisnis. Tanggal WO selesai berasal dari `completed_at`; tanggal pemasukan WO berasal dari tanggal status berubah menjadi `LUNAS`; pemasukan manual mengikuti `transaction_date` yang dipilih.
- [x] Pemasukan harian = jumlah pelunasan WO pada tanggal tersebut + pemasukan manual pada tanggal transaksi. Jangan tambahkan nilai WO berstatus hutang/NA ke pemasukan.
- [x] Jumlah pekerjaan harian = jumlah WO berstatus `DONE` berdasarkan tanggal menjadi `DONE`, terlepas dari status pembayaran. Pemasukan manual tidak menambah jumlah WO.
- [x] Status pembayaran WO yang belum `DONE` tetap `NA`; jangan izinkan pengaturan `HUTANG` atau `LUNAS` sebelum selesai. `DONE` dan `LUNAS` boleh terjadi dalam transisi atomik yang sama. `NA` menyatakan status belum diketahui, termasuk saat WO sudah `DONE` bila belum ditetapkan.
- [x] Hitung nominal tetap setiap tanggal, termasuk hari tanpa pemasukan maupun WO selesai. Nilai negatif diperbolehkan dan tidak dibawa ke hari berikutnya. Teruji pada `allocation-calculator.test.ts` dan snapshot tutup buku.
- [x] Total bulanan per kolom = jumlah hasil harian kolom tersebut, bukan menerapkan rumus sekali pada total bulan. Tampilan bulan berjalan dibatasi hingga hari ini; snapshot bulan tertutup mencakup seluruh tanggal bulan tersebut.
- [x] Bulatkan hasil akhir setiap kolom harian ke rupiah terdekat; referensi ke kolom lain menggunakan hasil yang sudah dibulatkan. Tepat setengah dibulatkan menjauhi nol (2,5 → 3; −2,5 → −3); kalkulator memakai bilangan rasional `bigint` dan sama untuk server/simulasi.
- [x] Kolom, nama, urutan dan rumus dinamis per cabang. Tidak ada tipe khusus kolom sisa: tabungan dan sisa lain dinyatakan sebagai rumus biasa.
- [x] Kantong merupakan jumlah kolom anggota untuk tampilan, bukan pengeluaran baru. Satu kolom hanya boleh berada di satu kantong. Alokasi dan transaksi pengeluaran aktual terpisah; jangan otomatis membuat transaksi pengeluaran atau mengaitkannya dengan alokasi.
- [x] Perubahan konfigurasi menghitung ulang seluruh bulan kalender berjalan sejak tanggal 1. Konfigurasi pertama pada tengah bulan juga berlaku sejak tanggal 1 bulan berjalan. Perubahan bulan baru tidak mengubah konfigurasi bulan sebelumnya yang belum ditutup.
- [x] Periode tertutup dibaca dari snapshot dan tidak berubah akibat edit konfigurasi, pelunasan berikutnya, atau perubahan data operasional. Arsip development lama tidak perlu direkonstruksi sebagai alokasi historis; beri penanda versi/ketersediaan agar tidak menyajikan hasil rekaan.
- [x] Hilangkan pilihan semua cabang dari seluruh aplikasi untuk tampilan dan query yang memiliki konteks cabang; selalu pilih satu cabang yang diizinkan. **Check-in karyawan dikecualikan:** satu aksi tanpa pemilihan cabang, mempertahankan pencatatan pada seluruh cabang terkait dan alur jeda/lanjut/check-out yang ada.
- [x] Ikuti permission yang sudah ada untuk pengaturan, laporan, WO, pembayaran, dan cabang; pastikan server tetap menegakkannya. Tidak menambah permission khusus tanpa keputusan lanjutan.

## 2. Audit awal dan inventaris

- [x] Baca `PROGRESS.md`, `AGENTS.md`, desain relevan di `designs/`, serta skill yang berlaku sebelum implementasi API/UI. Pertahankan perubahan pengguna yang belum di-commit.
- [x] Inventaris seluruh selector/pilihan semua cabang dan perilaku default melalui `rg` pada halaman, komponen, hooks, services, route, dan schema shared; catat juga beranda admin/karyawan, WO, Keuangan, tutup buku, lokasi, absensi, pengaturan, audit, client, serta grafik bila relevan.
- [x] Bedakan data global dari data bercabang: client dan administrasi lintas cabang yang memang global tidak boleh diam-diam kehilangan data atau mengubah makna hanya karena selector dihapus. Catat setiap endpoint dan keputusan filter secara eksplisit.
- [x] Telusuri semua jalur perubahan WO: pembuatan self-report/penugasan, edit, selesai, edit harga, perubahan pembayaran satuan/massal, pelunasan piutang satuan/massal, dan retry. Verifikasi guard serta query `closing_id` dan `expenses` masing-masing.
- [x] Telusuri ringkasan pemasukan, feed, grafik, piutang, detail buku, cron, snapshot, filter tanggal, dan invalidasi TanStack Query. Tandai mana yang merupakan kas aktual, WO selesai, atau snapshot historis agar istilah/angka tidak tercampur.
- [x] Audit data lokal sebelum migrasi: WO belum selesai dengan status pembayaran non-NA, WO selesai tanpa `completed_at`, transaksi pemasukan WO ganda/tanpa referensi, tanggal transaksi kosong, konfigurasi cabang, dan arsip yang sudah ada. Catat jumlah serta usulan penanganan; jangan diam-diam menghapus atau merekonstruksi data.
- [x] Periksa `apps/api/src/db/schema.ts`, migrasi yang ada dan `apps/api/src/db/seed.sql`; tentukan urutan migrasi aditif dan dampak pada D1 lokal sebelum penerapan.

## 3. Konteks satu cabang

- [x] Rancang sumber kebenaran cabang aktif di web, cara memilihnya saat login/refresh, dan persistensi navigasi. Jika user hanya memiliki satu cabang, pilih otomatis; jika memiliki beberapa cabang, wajib ada satu pilihan yang valid. Jangan otomatis memilih cabang yang tidak diizinkan.
- [x] Tangani user tanpa cabang, cabang dihapus/nonaktif, akses dicabut saat sesi berjalan, URL dengan cabang tidak sah, dan kegagalan memuat daftar cabang. Tampilkan keadaan yang jelas tanpa memanggil endpoint bercabang dengan filter kosong.
- [x] Pertahankan filter list/search di URL sesuai aturan proyek; pastikan back/forward, refresh, dan perpindahan cabang konsisten. Putuskan mana yang mengikuti cabang aktif dan mana yang membutuhkan parameter URL eksplisit; jangan biarkan dua sumber kebenaran bertentangan.
- [x] Pastikan setiap query key TanStack yang datanya bercabang memuat `branchId`; invalidasi atau ganti key saat cabang berganti sehingga data cabang lama tidak tampil sebagai cabang baru.
- [x] Ubah schema input shared, web service/hook dan route API terkait menjadi eksplisit satu `branchId` bila endpoint memang bercabang. Periksa cakupan `user.branchIds` pada server untuk setiap request, termasuk user `branch-view_all`; permission tersebut memungkinkan memilih cabang lain, bukan mengabaikan filter cabang.
- [x] Periksa query list/detail, agregasi, pagination, dashboard, grafik, export jika ada, cron dan route bersarang; hindari kebocoran data antar-cabang. Untuk operasi sistem yang memang perlu lintas cabang, seperti scheduler, pertahankan iterasi internal yang diperlukan.
- [x] Jangan tambahkan cabang aktif sebagai syarat check-in. Pertahankan pembuatan absensi untuk seluruh relasi cabang yang berlaku dan pembaruan seluruh absensi aktif saat jeda/lanjut/check-out; pastikan perubahan selector tidak mengubah payload atau perilakunya.
- [x] Periksa efek pada pelacakan lokasi yang saat ini berkaitan dengan absensi multi-cabang. Tampilan lokasi dapat dibatasi cabang aktif tanpa mengubah cakupan check-in atau pengiriman lokasi yang diperlukan.

## 4. Pembayaran dan sumber data harian

- [x] Terapkan aturan pembayaran di server untuk semua jalur, termasuk request langsung; UI hanya mencerminkan guard, bukan satu-satunya pengaman. Pembuatan WO belum selesai menyimpan `NA`; `HUTANG`/`LUNAS` memerlukan `DONE`.
- [x] Rancang dan implementasikan transisi `DONE` + `LUNAS` dalam satu batch bersama `completed_at`, tanggal transaksi, pemasukan, audit, guard foto dan permission. Hindari keadaan separuh selesai jika salah satu operasi gagal.
- [x] Untuk transisi `DONE`/`HUTANG` atau `DONE`/`NA` ke `LUNAS`, catat satu pemasukan dengan `transaction_date` tanggal saat transisi di Jakarta dan nominal `total_amount` WO. Self-report yang langsung selesai/lunas harus mengikuti aturan sama.
- [x] Buat guard/constraint yang sesuai untuk mencegah lebih dari satu pemasukan WO aktif, termasuk request bersamaan, retry, dan pelunasan massal; audit data duplikat sebelum menambahkan constraint. Audit lokal menemukan nol duplikasi, migrasi `0021` menambahkan indeks unik parsial, dan test integrasi mencakup retry/duplikasi.
- [x] Jika `LUNAS` dibatalkan pada periode pemasukan yang terbuka, batalkan pemasukan sebelumnya secara konsisten dan audit. Jika dilunasi lagi, buat pemasukan dengan tanggal baru; pastikan nominal lama tidak tetap terhitung. Tentukan representasi riwayat audit tanpa merusak arsip.
- [x] Perubahan `total_amount` WO lunas pada periode terbuka memperbarui transaksi pada tanggal pelunasan asal; hitung ulang alokasi tanggal itu. Tentukan guard terhadap pembaruan bersamaan dan pembatasan jika transaksi sudah ditutup.
- [x] Pertahankan pelunasan WO lama yang berasal dari bulan tertutup: transaksi baru masuk tanggal pelunasan pada bulan terbuka, tanpa mengubah snapshot status/nominal pada arsip sebelumnya. Tolak koreksi yang mengubah transaksi atau nilai yang sudah terkunci; jelaskan konflik di UI.
- [x] Tinjau status `DONE` yang tidak bisa dibatalkan saat ini, WO lama tanpa `completed_at`, dan perubahan status serentak dengan tutup buku; jangan menghitung tanggal penyelesaian memakai tanggal buat sebagai fallback tanpa keputusan data yang jelas.
- [x] Pemasukan manual memakai `transaction_date` yang dipilih dan terhitung sebagai nominal, bukan jumlah WO. Pertahankan idempotensi dan guard bulan tertutup yang sudah ada.
- [x] Perbarui feed, kartu, label, grafik dan detail WO/piutang yang terdampak; pisahkan kas diterima dari jumlah WO selesai dan dari alokasi. Jangan mengubah definisi laporan produktivitas selesai menjadi laporan pelunasan.

## 5. Model konfigurasi dan kalkulator

- [x] Rancang tabel konfigurasi per cabang/bulan, versi/revisi, kolom dengan ID stabil dan urutan, definisi rumus, kantong serta keanggotaan. Terapkan FK, keunikan cabang/bulan dan keunikan keanggotaan kolom sesuai batas D1/SQLite.
- [x] Simpan identitas kolom terpisah dari nama tampilan agar rename tidak merusak referensi. Snapshot harus menyimpan nama dan rumus sebagaimana saat tutup buku, bukan bergantung pada nama aktif.
- [x] Gunakan representasi ekspresi terstruktur dan tervalidasi untuk nominal tetap, pemasukan, jumlah WO selesai, referensi kolom, tambah, kurang dan persentase/perkalian nominal per WO. Tetapkan batas ukuran dan kedalaman ekspresi untuk menghindari input berlebihan; jangan pakai `eval` atau SQL dari input.
- [x] Validasi seluruh ekspresi, referensi pada cabang/konfigurasi yang sama, parameter numerik, ketergantungan melingkar, pembagian jika tidak didukung, dan keanggotaan kantong. Penghapusan kolom yang direferensikan harus ditolak dengan daftar dependensi yang bisa dipahami.
- [x] Hitung dependensi dengan urutan topologis yang deterministik; urutan tampilan tidak boleh memengaruhi hasil. Kantong dihitung sebagai agregasi hasil kolom, dan tidak otomatis dikurangkan dari pemasukan.
- [x] Gunakan aritmetika desimal atau rasional yang presisi, tentukan batas nilai aman dan aturan pembulatan simetris yang eksplisit; lakukan pembulatan di akhir setiap kolom sebelum dipakai kolom lain. Tampilkan bilangan bulat rupiah, termasuk nilai negatif.
- [x] Agregasi sumber melalui query dibatasi cabang, rentang tanggal Jakarta, `DONE` dan transaksi valid; gunakan tanggal eksplisit pelunasan, bukan waktu WO dibuat atau selesai. Bentuk kalender harian lengkap secara eksplisit, termasuk tanggal nol.
- [x] Kembalikan nilai sumber, hasil harian, total bulanan, definisi/nama kolom, dan status konfigurasi untuk tampilan dan penjelasan rumus. Tampilkan data kosong yang jelas jika konfigurasi belum disiapkan, bukan angka alokasi palsu.
- [x] Simulasi konfigurasi baru harus memakai kalkulator/kontrak yang sama dengan laporan server; jangan simpan sampai divalidasi dan disetujui pengguna dalam flow UI. Simulasi tidak mengubah transaksi atau snapshot.

## 6. Siklus konfigurasi bulanan

- [x] Pada aktivasi pertama, buat konfigurasi cabang untuk bulan kalender berjalan; hitung tanggal 1 sampai hari ini, termasuk hari sebelum aktivasi. Tentukan pesan awal jika konfigurasi kosong.
- [x] Pada bulan baru, salin konfigurasi terakhir cabang secara konsisten sebagai konfigurasi bulan baru. Tangani cabang baru, bulan tanpa aktivitas, scheduler tertinggal, dan pembuatan pertama oleh beberapa request bersamaan; jamin hanya satu konfigurasi per cabang/bulan.
- [x] Saat edit pada bulan berjalan, simpan revisi dan audit sebelum/sesudah, tingkatkan versi, lalu hitung ulang seluruh tanggal bulan berjalan berdasarkan konfigurasi baru. Jangan memutasi definisi yang digunakan snapshot tertutup.
- [x] Pastikan bulan sebelumnya yang masih terbuka memiliki konfigurasi bulan sendiri sebelum edit bulan baru; jangan menyalin mundur konfigurasi baru. Jika data konfigurasi sebelumnya belum ada saat fitur diaktifkan, tampilkan keterbatasan secara jelas dan jangan mengarang riwayat.
- [x] Periksa race edit konfigurasi versus perhitungan/cron: gunakan versi konfigurasi dan guard atomik saat menyimpan snapshot agar perubahan konfigurasi tidak menghasilkan snapshot dengan angka dan definisi berbeda. Test SQLite mengubah revisi tanpa mengubah definisi dan memastikan penutupan batal.

## 7. Tutup buku dan konsistensi

- [x] Perluas preview dan cron tutup buku untuk menghitung seluruh hari bulan yang ditutup berdasarkan konfigurasi bulan tersebut, termasuk hari tanpa transaksi. Pertahankan pengurutan retry periode lama dan status masalah per cabang.
- [x] Simpan snapshot konfigurasi dan versi, nama kolom/kantong, sumber harian pemasukan dan jumlah WO selesai, hasil harian tiap kolom/kantong, total bulanan dan metadata perhitungan/pembulatan.
- [x] Simpan snapshot, pengaitan transaksi/WO yang relevan, guard dan audit dalam satu batch D1. Verifikasi identitas/revisi data sumber dan konfigurasi, bukan hanya jumlah/total agregat yang dapat sama walau rinciannya berubah. Jika terjadi konflik, rollback dan retry.
- [x] Pertahankan snapshot kas dan WO yang ada, termasuk semantik periode pekerjaan selesai. Jangan menggunakan satu `closing_id` dengan cara yang mengunci kemampuan pelunasan WO tertutup pada bulan berikutnya.
- [x] Pastikan pelunasan bulan berikutnya tidak mengubah snapshot bulan asal, sedangkan transaksi pelunasan muncul pada snapshot bulan penerimaan. Pisahkan status saat penutupan dari status pembayaran terkini.
- [x] Tangani arsip development lama tanpa snapshot alokasi dengan penanda versi/tampilan belum tersedia; jangan menampilkan hasil yang direkonstruksi sebagai fakta historis. Pastikan migrasi tidak menghapus arsip lama secara diam-diam.

## 8. API, UI, akses dan dokumentasi

- [x] Definisikan schema Zod dan tipe bersama di `packages/shared` untuk konfigurasi, validasi, simulasi, hasil harian/bulanan dan snapshot. Pakai validasi parameter/body/query di semua route baru.
- [x] Tambahkan service kalkulasi, penyimpanan konfigurasi dan snapshot di `apps/api/src/services/`; route Hono berisi validasi, auth, permission, pemeriksaan cabang dan pemanggilan service. List endpoint baru mengikuti pagination proyek bila relevan.
- [x] Gunakan permission yang sudah tersedia untuk melihat laporan dan mengelola pengaturan; verifikasi akses role, cabang dan akses langsung API. Audit pembuatan/perubahan konfigurasi dan koreksi pembayaran.
- [x] Update `apps/api/api.http` untuk setiap endpoint yang baru/berubah dan contoh input/error yang relevan. Inspeksi route dengan Hono CLI tanpa menjalankan dev server.
- [x] Sebelum UI, inspeksi gambar desain relevan di `designs/` dan baca skill frontend/shadcn yang berlaku. Gunakan komponen dan token proyek, `cn()`, nama file kebab-case, `FormField`, service dan hook terpisah.
- [x] Buat pengaturan pada detail cabang untuk menambah/mengubah/mengurutkan kolom, menyusun rumus dan mengelola kantong; tampilkan dependensi, validasi, dampak hitung ulang sejak tanggal 1 dan simulasi sebelum simpan.
- [x] Buat tampilan Keuangan satu cabang dengan rincian tanggal, pemasukan, jumlah WO selesai, nilai kolom/kantong dan total bulan; tampilkan negatif dengan jelas, loading/error/empty state dan status periode.
- [x] Buat tampilan snapshot pada detail tutup buku, termasuk konfigurasi dan hasil harian yang tersimpan. Jelaskan bahwa angka alokasi tidak otomatis merupakan transaksi pengeluaran aktual.
- [x] Perbarui hooks dan invalidasi untuk penyelesaian WO, harga, status pembayaran, pemasukan manual, konfigurasi, cabang aktif dan tutup buku; pastikan cache cabang dan bulan tidak bercampur.

## 9. Verifikasi dan penyelesaian

- [x] Buat pemeriksaan bermakna untuk kalkulator: contoh Rp600.000, nol pemasukan, jumlah WO tanpa pemasukan, pemasukan tanpa WO selesai, nominal tetap, beberapa rumus sisa, beberapa kantong, referensi berantai, hasil negatif, pecahan positif/negatif, dan total bulanan.
- [x] Verifikasi penolakan referensi rusak, siklus, kolom di dua kantong, konfigurasi cabang lain, input besar/tidak valid, serta penghapusan kolom yang masih digunakan.
- [x] Verifikasi WO selesai tanggal 2/lunas tanggal 10; jumlah WO masuk tanggal 2 dan pemasukan masuk tanggal 10. Uji `DONE` + `LUNAS` sekaligus, perubahan sebelum `DONE` ditolak, pembayaran massal, retry, dan permintaan bersamaan tanpa duplikasi.
- [x] Verifikasi pembatalan lunas dan pelunasan ulang pada tanggal berbeda, edit harga pada bulan terbuka, penolakan perubahan transaksi tertutup, serta pelunasan WO lama setelah tutup buku tanpa mengubah arsip.
- [x] Verifikasi pemasukan manual bertanggal pilihan, tanggal Jakarta sekitar 00.00 WIB, hari kosong, akhir bulan, awal bulan dan tahun kabisat.
- [x] Verifikasi edit rumus pada tanggal 11 menghitung ulang tanggal 1–10; kolom baru/hapus berlaku sepanjang bulan berjalan; konfigurasi bulan sebelumnya tertunda tetap terpisah; konfigurasi awal tengah bulan berlaku sejak tanggal 1.
- [x] Verifikasi tutup buku atomik dan retry saat konfigurasi atau sumber berubah, nilai snapshot tetap setelah edit konfigurasi/transaksi bulan lain, dan arsip lama ditandai sesuai ketersediaan. Test mencakup perubahan rincian dengan total sama dan revisi konfigurasi yang berubah.
- [ ] Verifikasi flow UI lengkap melalui browser: perpindahan cabang lintas halaman, filter/cache, dashboard/WO/Keuangan/lokasi/CMS, konfigurasi-rumus-simulasi-simpan, koreksi pelunasan dan tampilan snapshot. Test jsdom dan integrasi API telah mencakup komponennya; pemeriksaan browser interaktif tetap perlu dijalankan.
- [x] Generate migrasi dengan `pnpm db:generate`, tinjau SQL dan dampaknya, lalu terapkan lokal dengan `pnpm db:migrate:local` sesuai aturan proyek; periksa foreign key dan hasil audit data. Jangan mengubah data tertutup atau membuang data tanpa keputusan eksplisit.
- [x] Jalankan typecheck `tsc --noEmit` untuk paket yang terdampak dan pemeriksaan yang relevan tanpa dev server/build. Catat hasil sebenarnya, batas pengujian runtime/browser dan masalah terbuka di `PROGRESS.md`.
- [x] Centang checklist hanya setelah pekerjaan dan pemeriksaannya selesai; perbarui `PROGRESS.md` setelah fitur/schema/endpoint berubah dan setelah setiap commit. Jangan menganggap rencana ini sebagai implementasi yang sudah ada.

Semua item implementasi dan verifikasi otomatis lainnya di atas telah diselesaikan. Checklist tidak menyatakan deployment, perangkat seluler, atau browser production sudah diuji.
