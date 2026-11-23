# Rangkuman migrasi data spreadsheet

Status: **rencana; belum diimplementasikan dan belum ada data spreadsheet yang diimpor**. Dokumen ini mencatat keputusan pengguna dan hal yang perlu diperiksa setelah file tersedia.

## Sumber data

- Periode data dimulai Januari 2025 sampai saat migrasi dilakukan. Tanggal bisnis mengikuti waktu Jakarta.
- Setiap cabang memiliki satu file Google Sheets tersendiri. Setiap file memiliki banyak sheet bulanan dan satu sheet khusus bernama `LOGGER`.
- Sheet bulanan mencatat jumlah pekerjaan dan pemasukan per tanggal. Pemasukan spreadsheet dihitung dari jumlah pekerjaan dikalikan harga dasar.
- Kolom alokasi tersedia per hari, tetapi kolom dan rumus dapat berbeda pada setiap bulan dan cabang. Pengguna akan mengatur sendiri konfigurasi alokasi per cabang dan bulan; sistem menghitungnya berdasarkan sumber harian.
- `LOGGER` mencatat pekerjaan individual sejak **29 Agustus 2026**, termasuk tanggal pembuatan pekerjaan, customer, pekerja, dan status pembayaran. Ketersediaan serta susunan sebenarnya perlu diperiksa pada file.
- Tidak ada pemasukan manual atau pengeluaran manual dari spreadsheet yang perlu diimpor.

## Aturan pekerjaan dan pemasukan

- Harga dasar migrasi adalah **Rp200.000 per pekerjaan** untuk seluruh data yang dijelaskan; pengguna menyatakan tidak ada pekerjaan dengan harga berbeda.
- Setiap pekerjaan dianggap selesai (`DONE`) pada tanggal pengerjaan yang tersedia. Untuk `LOGGER`, tanggal pembuatan yang tersedia digunakan sebagai tanggal pengerjaan dan selesai.
- Untuk **1 Januari 2025 sampai 28 Agustus 2026**, sumbernya adalah jumlah pekerjaan per tanggal di sheet bulanan. Seluruh pekerjaan dianggap lunas. Jumlah pekerjaan dan pemasukan harian adalah jumlah pada sheet dan jumlah tersebut × Rp200.000.
- Untuk **29 Agustus 2026 sampai tanggal migrasi**, masukkan pekerjaan individual dari `LOGGER` dan pertahankan status pembayaran `LUNAS`, `HUTANG`, atau `N/A` sesuai data. `N/A` dipetakan ke status aplikasi `NA`.
- Jika tanggal pelunasan tidak tersedia untuk pekerjaan `LUNAS`, gunakan tanggal pengerjaan sebagai tanggal pelunasan. Ini asumsi migrasi, termasuk untuk pekerjaan yang sebenarnya mungkin dibayar pada hari lain.
- `HUTANG` dan `N/A` tidak menghasilkan pemasukan sampai dilunasi melalui aplikasi. Perlakuan piutang dan pelunasan mengikuti aplikasi yang ada.
- Untuk setiap cabang dan tanggal sejak 29 Agustus, bandingkan jumlah pekerjaan sheet bulanan dengan jumlah baris `LOGGER`. Jika rekap 12 dan `LOGGER` 10, dua pekerjaan sisanya dianggap lunas masing-masing Rp200.000, tanpa mengarang customer atau pekerja.
- Tanggal kosong pada rekap dianggap tidak ada pekerjaan. Biaya dan alokasi tetap dapat berlaku pada hari tersebut sesuai konfigurasi alokasi bulan terkait.

## Customer, pekerja, dan cabang

- Pengguna akan membuat cabang terlebih dahulu dan menentukan file spreadsheet yang cocok untuk setiap cabang.
- Customer digabung dalam daftar customer global aplikasi; nama pada `LOGGER` digunakan sebagai dasar. Pengguna meminta penanganan sederhana untuk nama-nama customer.
- Pengguna membuat dan menentukan pemetaan akun pekerja secara manual. Empat akun pekerja akan dihubungkan ke seluruh cabang agar mudah digunakan.
- Pekerjaan dapat tidak memiliki pekerja, termasuk selisih yang tidak memiliki rincian pada `LOGGER`. Jangan mengarang nama pekerja atau customer untuk data agregat.

## Alokasi dan tutup buku

- Pengguna menentukan rumus dan kolom alokasi untuk setiap cabang dan bulan. Nilai alokasi spreadsheet tidak otomatis dijadikan hasil impor; aplikasi menghitungnya sendiri dari sumber harian.
- Pemasukan alokasi untuk periode sebelum 29 Agustus berasal dari jumlah pekerjaan × Rp200.000. Sejak 29 Agustus, pemasukan mengikuti status lunas pada `LOGGER` ditambah selisih rekap yang dianggap lunas; jumlah pekerjaan mengikuti rekap setelah rekonsiliasi.
- Rumus alokasi mengikuti aturan aplikasi: per hari, kolom tetap dihitung pada hari tanpa pemasukan, nilai dapat negatif, hasil rupiah dibulatkan, dan total bulan merupakan jumlah hasil harian. Kantong adalah pengelompokan, bukan transaksi pengeluaran.
- Setiap bulan sebelum bulan kalender berjalan pada **saat migrasi** ditutup dengan snapshot setelah sumber dan konfigurasi bulan tersebut disiapkan. Bulan kalender saat migrasi tetap terbuka dan dinamis.
- Contoh: jika migrasi dilakukan pada Desember 2026, November 2026 termasuk periode yang ditutup dan Desember 2026 tetap terbuka.
- Aplikasi saat ini belum memiliki alur untuk memasukkan konfigurasi historis per bulan maupun sumber agregat historis yang dapat dipakai semua laporan dan snapshot. Dukungan migrasi tersebut perlu dirancang dan diimplementasikan; jangan menganggapnya sudah tersedia.

## Database dan pemeriksaan

- Database lokal telah di-reset pada 23 November 2026 atas permintaan pengguna. Pengguna akan membuat cabang dan akun untuk pemetaan; data yang dibuat setelah reset ini harus dipertahankan saat migrasi.
- Tujuan akhirnya adalah database produksi yang mencakup data spreadsheet. Eksekusi pada database lokal dan produksi adalah operasi terpisah; target serta waktu pelaksanaan harus jelas.
- Migrasi direncanakan untuk dilakukan satu kali per sumber, dengan pencegahan impor ganda dan laporan hasil agar percobaan ulang tidak menggandakan data.
- Sebelum penutupan buku, cocokkan per cabang dan tanggal: jumlah rekap, jumlah baris `LOGGER`, selisih, jumlah berdasarkan status, nilai pemasukan, dan total bulanan. Periksa bahwa status hutang/N/A dan piutang terbawa dengan benar.
- Validasi sebelum menyimpan: format tanggal, jumlah pekerjaan bulat dan tidak negatif, status dikenal, pemetaan cabang dan pekerja, duplikasi, dan kecocokan rekap dengan nilai pemasukan × Rp200.000. Catat masalah per file, sheet, tanggal, dan baris untuk ditinjau.
- Hasil perhitungan alokasi per bulan perlu ditinjau bersama konfigurasi yang pengguna masukkan sebelum snapshot bulan tersebut ditetapkan.

- Pelaksanaan skema awal selesai: `work_orders.client_id`, `work_orders.plate_number`, dan kolom terkait di `closing_work_order_snapshots` dibuat nullable di DB (migrasi `0024`), sementara validasi API dan web tetap mewajibkannya.

## Keputusan lanjutan yang sudah ditetapkan

- **Selisih jumlah pekerjaan (`LOGGER` vs sheet bulanan):** selalu mengikuti jumlah pada sheet bulanan; selisih pekerjaan dianggap berstatus `LUNAS` tanpa mengarang customer atau pekerja.
- **Pemetaan nama customer:** pencocokan nama persis (*exact match*) dianggap sebagai client yang sama (*keep it simple*).
- **Tampilan arsip tutup buku historis:** bulan historis yang ditutup diperlakukan dan ditampilkan seperti arsip tutup buku normal.

## Hal yang masih perlu dipastikan melalui file atau keputusan lanjutan

1. Struktur file dan tab sebenarnya, format tanggal, posisi header, rumus, baris total, nilai kosong, serta cara mengekspor atau membaca Google Sheets secara konsisten.
2. Pemetaan nama pekerja pada `LOGGER` (termasuk nama kosong atau ejaan berbeda) ke 4 akun pekerja aplikasi.
3. Alur pengguna memasukkan konfigurasi alokasi historis setiap cabang/bulan, proses peninjauan, dan kapan snapshot ditutup secara final.
4. Cara menandai transaksi, waktu selesai, dan pelunasan yang berasal dari asumsi migrasi, termasuk agar arsip tidak mengklaim waktu yang sebenarnya tidak tersedia.
5. Jadwal pengambilan salinan sumber final, pelaksanaan pada database lokal/produksi, serta verifikasi akhir.
