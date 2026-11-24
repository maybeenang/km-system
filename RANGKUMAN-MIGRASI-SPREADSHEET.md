# Rangkuman migrasi data spreadsheet

> Pembaruan 24 November 2026: alokasi dinonaktifkan. Bagian historis di bawah mencatat keputusan saat migrasi sebelumnya; migrasi saat ini tidak membaca konfigurasi atau menghasilkan snapshot alokasi.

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

- **Selisih jumlah pekerjaan (`LOGGER` vs sheet bulanan):** selalu mengikuti jumlah pada sheet bulanan; selisih `Sheet > Log` dianggap berstatus `LUNAS` tanpa mengarang customer atau pekerja. Untuk kasus `Log > Sheet` yang valid (termasuk `HUTANG` Bitung `2026-10-15`, Jakarta `2026-04-08/23`, Bekasi `2026-06-13`, `2026-08-12`), seluruh baris log valid tetap diimpor.
- **Duplikat spam Bekasi (`18–19 Jun 2026`):** baris re-log spam di tab `CATATAN` (`[50, 51, 52, 54, 55, 56, 57]`) dikecualikan agar jumlah harian cocok dengan rekap sheet (`18 Jun = 7`, `19 Jun = 3`).
- **Batas tanggal mulai log per cabang:** mengikuti tanggal awal tab log tiap cabang (`Bitung`: `2026-08-27`, `Jakarta (Repan)`: `2026-02-06`, `Bekasi (Eboy)`: `2026-06-02`).
- **Selisih harga selain Rp200.000:** selisih pada Jakarta (`30` hari mismatch, neto `+Rp7.000.000`) dan kolom `BAYARAN LEBIH` Bekasi (`+Rp4.050.000`) dicatat agar total kas bulanan cocok 100% dengan spreadsheet (selisih positif dicatat sebagai pemasukan penyesuaian harian non-WO; selisih negatif pada `4` hari di Jakarta didistribusikan ke `total_amount` WO hari terkait).
- **Status `N/A` di Bekasi (`CATATAN`):** seluruh `N/A` pada bulan yang sudah lewat (`2026-06` s/d `2026-10`) dianggap `LUNAS`; bulan berjalan saat migrasi (`2026-11`) tetap `NA`.
- **Normalisasi status & customer:** seluruh typo/variasi status (`lUNAS`, `Lunas`, `LUNAD`, `LUNAA`, `700, LUNAS`, `LUNAS, 800`) dinormalisasi ke `LUNAS`; nama customer digabung secara *case-insensitive* (`trim + lowercase`) untuk menghindari duplikasi beda huruf besar/kecil.
- **Tampilan arsip & bulan kosong:** bulan historis yang ditutup diperlakukan seperti arsip tutup buku normal. Bulan tanpa aktivitas/sheet (`2025-07` Jakarta `0` unit, `2026-03`–`2026-05` Bekasi) tetap dibuatkan arsip tutup buku `0` pekerjaan tanpa alokasi biaya tetap (Rp0) agar deret bulan tidak bolong.
- **Pemetaan pekerja (`@lid`):**
  - `19147467534467@lid` → `gigih`
  - `200278804545556@lid` → `rendi`
  - `13366324162572@lid` → `aben`
  - `198715721707665@lid` → `farhan` (user baru `Farhan`, role `karyawan`, cabang `Bitung` & `Jakarta (Repan)`)
  - `77893745004688@lid` → tanpa pekerja (`null`)
  - `25757002817768@lid` → `depkan`
  - `6206311661589@lid` → tanpa pekerja (`null`)
- **Konfigurasi alokasi & keamanan file:** rumus alokasi historis disimpan di file config JSON migrasi (`apps/api/.private/migration-config.json`), dan folder `excels/` ditambahkan ke `.gitignore`.

## Sumber file dan pemetaan cabang (D1 lokal)

File snapshot spreadsheet berada di folder `excels/` (belum masuk `.gitignore`):

| File | Cabang (`branches` D1 lokal) | Akun terkait (`user_branches`) |
| :--- | :--- | :--- |
| `excels/CATATAN KM.xlsx` | `Bitung` (`id=1`) | `yayan`, `gigih`, `rendi`, `aben` (+ `superadmin`) |
| `excels/CATATAN KM REPAN.xlsx` | `Jakarta (Repan)` (`id=2`) | `yayan`, `gigih`, `rendi`, `aben` |
| `excels/CATATAN KM BEKASI.xlsx` | `Bekasi (Eboy)` (`id=3`) | `eboy`, `depkan` |

### Hasil inspeksi 3 file (`excels/`)

1. **Bitung (`excels/CATATAN KM.xlsx`)**
   - `23` sheet bulanan (`2025-01` s/d `2026-11`), total `4.552` unit, `0` mismatch harga (`UNIT × 200`). Variasi layout: header di baris 2 pada Jan–Mar 2025 (`REKAP JANUARI `, `REKAP FEBRUARI`, `MARET`), header di baris 1 pada Apr 2025–Nov 2026; formula `COUNTIFS/COUNTIF` mulai Sep 2026.
   - Tab log `LOGGER`: `633` baris (`2026-08-27` s/d `2026-11-23`), `0` duplikat `chatId`, status `LUNAS: 537`, `HUTANG: 79`, `N/A: 17`.
   - `4` sheet diabaikan: `TEMPLATE`, `CATATAN KM`, `LOGGER BACKUP`, `Copy of LOGGER`.
   - Anomali: `2026-10-15` (`Log > Sheet`: `1` vs `0` karena rumus sel `B16:B17` terhapus, menyembunyikan 1 `HUTANG` `mas joko`); `4` baris `LOGGER` pada `2026-08-27..28` (`LUNAS` semua).

2. **Jakarta / Repan (`excels/CATATAN KM REPAN.xlsx`)**
   - `17` sheet bulanan (`2025-07` s/d `2026-11`, `2025-07` = `0` unit), total `1.551` unit.
   - **30 hari mismatch harga** (`PENDAPATAN KOTOR ≠ UNIT × 200`), selisih bersih `+Rp7.000.000` (campuran selisih positif dan negatif, bukan Rp200.000 flat).
   - Tab log `LOGGER`: `914` baris (`2026-02-06` s/d `2026-11-23`), `0` duplikat `chatId`.
   - Variasi/anomali status: `LUNAS: 826`, `lUNAS: 36`, `Lunas: 5`, `HUTANG: 13`, `N/A: 32`, `700, LUNAS: 1`, `LUNAS, 800: 1`.
   - Anomali rekonsiliasi: `28` hari `Sheet > Log` (`+92` unit, dominan Feb 2026 sebelum bot rutin), `2` hari `Log > Sheet` (`2026-04-08`: 2 vs 1; `2026-04-23`: 2 vs 0).

3. **Bekasi / Eboy (`excels/CATATAN KM BEKASI.xlsx`)**
   - `15` sheet bulanan (`2025-06` s/d `2026-11`), total `574` unit; **bulan `2026-03`, `2026-04`, dan `2026-05` tidak ada**.
   - Kolom tambahan `BAYARAN LEBIH` pada Jun–Agu 2026 dengan total `+Rp4.050.000`.
   - Tab log bernama **`CATATAN`** (bukan `LOGGER`): `477` baris (`2026-06-02` s/d `2026-11-23`).
   - **Duplikat `chatId`:** `ACEB74976CA0D44FF32D15FEC5D3BE40` muncul `8×` pada 18–19 Jun 2026 (baris 43–50), menyebabkan lonjakan `Log=10` vs `Sheet=3` pada `2026-06-19`.
   - Typo & status: `LUNAS: 231`, `LUNAD: 1`, `LUNAA: 1`, `HUTANG: 6`, `N/A: 238` (seluruh `105` baris Okt dan `74` baris Nov 2026 serta `42` baris Sep 2026 berstatus `N/A`).
   - Anomali rekonsiliasi: `2` hari `Sheet > Log` (`2026-06-02`, `2026-06-14`) dan `3` hari `Log > Sheet` (`2026-06-13`: 3 vs 0; `2026-06-19`: 10 vs 3; `2026-08-12`: 2 vs 1).

4. **Identitas pekerja (`sender` `@lid`) & customer lintas cabang**
   - Terdapat `7` `@lid` unik (pemetaan harus memakai `@lid`, bukan teks tampilan):
     - `19147467534467@lid` (`Muhammad reffo gigih erlando`) — Bitung `352`, Repan `42`
     - `200278804545556@lid` (`rendi` / `rendioktaviansyah` / `Rendj ojtaviansyah` / `Rendi oktaviansyah` / `uby` / `..`) — Bitung `9`, Repan `756`
     - `13366324162572@lid` (`.`) — Bitung `272`, Repan `16`
     - `198715721707665@lid` (`hann`) — Repan `95`
     - `77893745004688@lid` (`0km`) — Repan `5`
     - `25757002817768@lid` (`0 km`) — Bekasi `470`
     - `6206311661589@lid` (`BS`) — Bekasi `7`
   - Customer global: `693` nama persis (*exact match*), `37` muncul di >1 cabang, dan `53` grup variasi huruf besar/kecil.

## Hal yang masih perlu dipastikan melalui keputusan lanjutan

1. **Pengisian konfigurasi alokasi historis per cabang & bulan** di `apps/api/.private/migration-config.json` (berdasarkan rumus aplikasi `AllocationConfiguration`).
2. **Peninjauan hasil `--dry-run` & uji penuh di D1 lokal** (Dashboard, WO, Keuangan, Alokasi, Piutang, Tutup Buku).
3. **Pengambilan salinan `.xlsx` final saat cutover & eksekusi ke D1 produksi.**
