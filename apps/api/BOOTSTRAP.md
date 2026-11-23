# Seed data awal dari D1 lokal

Perintah ini menyalin cabang dan urutannya, user beserta hash password, peran dan permission, relasi user-cabang, serta pengaturan dan override cabang. Data transaksi, pekerjaan, alokasi, absensi dan audit tidak disalin.

Di direktori `apps/api`, jalankan:

```sh
pnpm db:export-bootstrap
```

Hasilnya `.private/bootstrap.sql`, dibuat dengan izin baca/tulis hanya untuk pemilik dan dikecualikan dari Git. File ini berisi informasi pribadi dan **hash password yang mempertahankan password akun sumber**; perlakukan sebagai rahasia. Salin dengan aman jika deployment dilakukan dari mesin lain, dan hapus salinan setelah digunakan. Perintah membuat ulang file dari keadaan D1 lokal saat dijalankan; jalankan kembali setelah mengubah data yang ingin dibawa.

Untuk database produksi baru yang masih kosong, pastikan binding D1 di konfigurasi sudah menunjuk database produksi yang benar, lalu jalankan dari `apps/api`:

```sh
pnpm exec wrangler d1 migrations apply bengkel-db-prod --remote
pnpm exec wrangler d1 execute bengkel-db-prod --remote --file=./.private/bootstrap.sql
```

Ganti `bengkel-db-prod` dengan nama database yang dikonfigurasi. **Jangan jalankan `seed.sql` sebelum bootstrap ini**: seed standar menambahkan `Cabang Pusat` dan akun admin bawaan. Bootstrap sudah berisi peran, permission, akun admin, cabang dan setting dari database sumber. Semua pengguna memakai password sumber sampai diganti; ganti password admin bawaan sebelum produksi digunakan.

Penambahan memakai nama cabang, username, nama role, dan slug permission. Nama cabang harus unik; ekspor menolak nama duplikat. Menjalankan file dua kali pada database baru tidak menggandakan data, tetapi file ini tidak menghapus atau memperbarui data yang sudah ada. Jangan gunakan untuk menyelaraskan akses atau mengganti password pada database yang sudah dipakai: relasi dan nilai yang ada tetap ada, dan seed dapat menambahkan relasi yang belum ada. Data sumber dan target harus dibandingkan sebelum menjalankan pada database yang tidak kosong.
