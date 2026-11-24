# Panduan migrasi ulang data Excel

Panduan ini menjelaskan cara mengganti data operasional lokal dan produksi dengan data dari file Excel baru, sambil mempertahankan akun, password, cabang, role, permission, dan pengaturan yang berlaku saat migrasi dilakukan.

**Status: belum tersedia satu perintah aman untuk menjalankan seluruh proses.** Skrip pembersihan data operasional dan pencocokan ID untuk produksi harus disiapkan dan diuji terlebih dahulu. Jangan menjalankan impor produksi sampai hasil lokal dan paket produksi diperiksa.

## Cakupan

Data pekerjaan, pemasukan, piutang, client, dan tutup buku dibentuk ulang berdasarkan hasil migrasi Excel. Data operasional di luar Excel, seperti transaksi manual, absensi, lokasi, dan audit lama, termasuk dalam cakupan pembersihan yang diminta. Akun dan pengaturan dipertahankan.

Foto dan struk tersimpan di R2, terpisah dari database. Backup maupun reset D1 tidak menghapus atau mencadangkan objek R2; tentukan penanganan objek tersebut sebelum pembersihan.

Migrasi mengikuti aturan yang sudah ada, bukan salinan mentah seluruh isi Excel. Contohnya, selisih rekap dapat menghasilkan pekerjaan atau pemasukan penyesuaian. Skrip saat ini tidak mengimpor pengeluaran manual dari spreadsheet. Periksa kembali seluruh asumsi untuk file baru.

## 1. Siapkan file Excel

Tempatkan file baru di folder `excels/`. Pada 24 November 2026, file baru yang ditemukan adalah:

| Cabang | File baru |
| --- | --- |
| Bitung | `CATATAN KM (1).xlsx` |
| Jakarta (Repan) | `CATATAN KM REPAN (1).xlsx` |
| Bekasi (Eboy) | `CATATAN KM BEKASI (1).xlsx` |

Simpan file lama sampai migrasi dan verifikasi selesai. Folder `excels/` tidak masuk Git.

## 2. Backup lokal dan produksi

Dari root proyek, buat snapshot lokal dengan nama baru:

```sh
node apps/api/scripts/db-snapshot.mjs freeze --name sebelum-impor-excel-baru
```

Snapshot tersimpan di `apps/api/.private/snapshots/`. Jika nama tersebut sudah ada, gunakan nama baru; jangan menimpa snapshot yang ada tanpa memastikan isinya.

Ekspor database D1 produksi ke file privat:

```sh
pnpm --filter @bengkel/api exec wrangler d1 export bengkel-db-prod --env production --remote --output .private/backup-produksi-sebelum-impor.sql
```

Pastikan file backup produksi belum ada atau pilih nama baru agar tidak menimpanya. Periksa keberhasilan ekspor dan simpan cadangan dengan aman sebelum pembersihan. Backup mengandung data pribadi dan hash password; jangan bagikan atau commit. Backup D1 tidak mencakup foto atau struk di R2.

## 3. Tentukan sumber akun dan pengaturan

Bandingkan keadaan lokal dan produksi untuk:

- User, status aktif, dan password yang tersimpan.
- Cabang, urutan cabang, serta hubungan user-cabang.
- Role, permission, dan permission langsung pada user.
- Pengaturan umum dan pengaturan per cabang.

Gunakan produksi sebagai sumber jika itu keadaan yang ingin dipertahankan. Catat dan cocokkan **ID serta relasi**, bukan hanya nama dan jumlah. Pengguna dan cabang yang berbeda ID dapat membuat pekerjaan hasil migrasi terhubung ke akun atau cabang yang salah.

`pnpm --filter @bengkel/api db:export-bootstrap` hanya mengekspor data master **dari lokal** ke `apps/api/.private/bootstrap.sql`. File ini tidak menyelaraskan database yang sudah ada dan tidak otomatis mempertahankan ID. Jangan menganggapnya sebagai backup akun produksi. Snapshot lama dan file bootstrap lama juga belum tentu mencerminkan keadaan terbaru.

## 4. Sesuaikan dan audit konfigurasi

Tinjau `apps/api/.private/migration-config.json`, terutama:

- `file` pada setiap cabang: arahkan ke file baru yang benar.
- `senderMap`: pastikan seluruh identitas pekerja terpetakan ke username yang benar.
- `logStartDate` dan nama sheet log masing-masing cabang.
- `currentOpenPeriod`: pilih periode yang seharusnya masih terbuka. Nilai saat panduan ini dibuat adalah `2026-11`.
- `basePrice`, pemetaan status, dan aturan rekonsiliasi pemasukan.
- `excludeLogRows` pada Bekasi: nomor baris yang sebelumnya dikecualikan harus diperiksa ulang terhadap file baru. Perubahan urutan baris bisa menyebabkan pekerjaan yang valid ikut terbuang.

Periksa juga sheet baru, tanggal, isi status, dan asumsi data yang tidak tersedia di Excel. Pertahankan cadangan konfigurasi sebelum mengubahnya.

## 5. Jalankan dry-run

Setelah konfigurasi mengarah ke file baru, jalankan dari root proyek:

```sh
pnpm --filter @bengkel/api db:migrate-spreadsheets --dry-run
```

Dry-run membaca file dan database lokal untuk pemetaan, tetapi tidak mengimpor data. Cocokkan laporan per cabang, bulan, dan tanggal dengan Excel: jumlah pekerjaan, pemasukan, piutang, client, pekerja, selisih rekap dengan log, serta periode tutup buku.

Dry-run awal pada 24 November 2026 menggunakan tiga file `(1)` dan konfigurasi lama menghasilkan **6.708 pekerjaan**, **644 client**, **pemasukan Rp1.304.850.000**, dan **244 piutang senilai Rp48.600.000**. Ini baru hasil sementara, bukan persetujuan atas aturan atau kecocokan data. Konfigurasi permanen belum diubah oleh dry-run tersebut.

## 6. Siapkan dan jalankan migrasi lokal

1. Buat dan tinjau skrip pembersihan **khusus data operasional**, dengan urutan yang menghormati foreign key. Pastikan akun, cabang, role, permission, pengaturan, dan identitas sistem dipertahankan.
2. Uji pembersihan tersebut pada salinan database. Periksa data yang tersisa, integritas, dan foreign key.
3. Bersihkan database lokal yang dituju menggunakan proses yang sudah diuji.
4. Impor data baru:

   ```sh
   pnpm --filter @bengkel/api db:migrate-spreadsheets --apply-local
   ```

5. Periksa hasil lokal terhadap dry-run dan Excel: jumlah dan nilai per cabang/bulan, piutang dan status pembayaran, pengguna pelaksana, client, tutup buku, integritas, serta foreign key. Periksa contoh data langsung di aplikasi.

`--apply-local` tidak membersihkan database. Jangan menjalankannya di atas data lama untuk mengganti seluruh data: skrip menggunakan `INSERT OR IGNORE` dan melewati periode yang sudah ditutup.

## 7. Siapkan dan uji paket produksi

Setelah lokal disetujui, buat ekspor SQL:

```sh
pnpm --filter @bengkel/api db:migrate-spreadsheets --export-sql
```

Perintah ini membangun staging dari migrasi dan `apps/api/.private/bootstrap.sql`, lalu membuat ulang isi folder `apps/api/.private/migration-sql/`. Simpan paket lama jika masih dibutuhkan. Karena bootstrap generik dapat menghasilkan ID berbeda, **jangan langsung mengimpor paket ke produksi**.

Sebelum produksi:

1. Pastikan sumber master adalah data akun dan pengaturan yang diputuskan pada langkah 3.
2. Cocokkan atau sesuaikan ID dan relasi user, cabang, role, permission, dan pengaturan pada staging dengan target produksi.
3. Buat skrip pembersihan produksi yang hanya menghapus data operasional yang disepakati.
4. Uji reset dan seluruh file impor pada database terisolasi dengan kondisi yang menyerupai produksi. Bandingkan hasil dan periksa foreign key.
5. Siapkan waktu migrasi ketika aplikasi tidak digunakan, karena impor beberapa file bukan satu transaksi menyeluruh dan data produksi dapat sementara tidak lengkap.

**Jangan jalankan** `.private/replace-production.mjs` atau `.private/reset-production.sql` yang tersisa dari migrasi sebelumnya untuk proses ini. Keduanya dibuat untuk reset penuh sebelumnya dan menghapus akun serta pengaturan sebelum memasukkan bootstrap lama.

## 8. Migrasi dan verifikasi produksi

Setelah backup, paket, dan skrip produksi tervalidasi:

1. Hentikan penggunaan aplikasi selama pembersihan dan impor.
2. Bersihkan hanya data operasional sesuai skrip yang diuji, lalu impor seluruh paket dalam urutan yang benar. Jika ada kegagalan, hentikan dan selidiki; jangan menganggap data sudah lengkap.
3. Cocokkan produksi dengan Excel dan hasil lokal: pekerjaan, pemasukan, piutang, client, dan tutup buku per cabang/periode.
4. Periksa integritas relasi/foreign key, akun dan pengaturan yang dipertahankan, serta contoh pekerjaan dan piutang di aplikasi.
5. Catat hasil dan batas verifikasi di `PROGRESS.md`. Tangani objek R2 sesuai keputusan pada bagian cakupan.

Perubahan fitur edit profil yang masih ada di workspace ketika panduan ini dibuat belum di-commit atau dideploy. Migrasi data tidak otomatis menerbitkan perubahan kode tersebut.
