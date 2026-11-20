# Konfigurasi environment API

`wrangler.toml` di repository menunjuk database pengembangan lokal. Siapkan konfigurasi environment terpisah dengan ID D1 dan binding R2 milik environment tujuan sebelum deploy. Jangan gunakan `local-dev-db` sebagai ID produksi. Binding `PHOTOS_BUCKET` harus tersedia bila foto disimpan di R2; tanpa binding aplikasi memakai D1 blob storage.

Konfigurasikan `JWT_SECRET`, `EMAIL_PROVIDER`, `EMAIL_FROM`, `RESEND_API_KEY`, dan `ALLOWED_ORIGINS`. Gunakan secret berbeda untuk tiap environment dan simpan secret melalui mekanisme secret Cloudflare. `ALLOWED_ORIGINS` berupa origin frontend yang dipercaya dan dipisahkan koma; default hanya `http://localhost:5173`. Set `VITE_API_URL` pada frontend ke origin API yang sesuai dan verifikasi cookie `SameSite=Lax` bekerja dengan domain frontend dan API yang dipilih.

Sebelum deploy, buat backup D1 dan pastikan prosedur restore diuji pada database terpisah. Audit dan terapkan seluruh migrasi yang belum diterapkan pada database tujuan, termasuk `0015`–`0019`, sebelum menjalankan kode baru. Migrasi sesi menyebabkan token lama ditolak sehingga semua pengguna harus login kembali. Migrasi `0017` menyalin detail arsip lama dari data saat migrasi, bukan merekonstruksi data historis asli. Jangan menerapkan migrasi atau deploy ke environment tujuan tanpa memastikan target dan kesiapan rollback.

Cron `0 17 * * *` berjalan pukul 00.00 WIB. Setelah deployment, periksa trigger, log Worker, dan endpoint masalah tutup buku; verifikasi penyelesaian dan retry pada staging. Pastikan pengiriman email, akses foto R2, login/logout, dan kebijakan CORS bekerja pada domain tujuan. Atur pemantauan kegagalan cron dan kapasitas D1/R2 sesuai operasional.
