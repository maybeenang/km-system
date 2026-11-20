# Pengiriman email verifikasi

Alur ganti sandi memanggil kontrak `EmailSender` di `src/lib/email/email-sender.ts`. Adapter Resend hanya ada di `resend-email-sender.ts` dan dipilih oleh `create-email-sender.ts`; penyedia lain dapat ditambahkan dengan mengimplementasikan kontrak yang sama dan memperbarui factory. Logika verifikasi tidak bergantung pada SDK atau respons Resend.

Untuk lokal, salin `.dev.vars.example` menjadi `.dev.vars` dan isi `JWT_SECRET`, `EMAIL_PROVIDER=resend`, `EMAIL_FROM`, dan `RESEND_API_KEY`. Gunakan domain pengirim yang telah diverifikasi pada penyedia dan jangan commit kredensial. Untuk environment yang dideploy, konfigurasi binding/secret pada environment masing-masing; gunakan `wrangler secret put RESEND_API_KEY` untuk API key dan jangan menaruh key di `wrangler.toml`. `EMAIL_FROM` dan `EMAIL_PROVIDER` juga harus tersedia sebagai binding. Pastikan `JWT_SECRET` acak dan berbeda untuk tiap environment.

Atur `ALLOWED_ORIGINS` sebagai daftar origin frontend yang dipercaya, dipisahkan koma (contoh `https://app.example.com`). Tanpa konfigurasi, hanya `http://localhost:5173` diizinkan untuk CORS. Pastikan kebijakan cookie dan domain frontend/API diuji pada environment deployment.

Admin mengisi email pada pengaturan user. Pengguna yang sudah login dapat meminta kode ke email tersebut; kode berlaku 10 menit, permintaan ulang minimal 60 detik, dan maksimal 5 percobaan per kode. Hanya hash kode yang disimpan. Kode menjadi tidak berlaku jika email atau sandi akun berubah. Ganti sandi oleh user atau admin menaikkan versi sesi sehingga access token dan refresh token lama ditolak; cookie refresh perangkat saat ini juga dihapus.

Resend harus dikonfigurasi sebelum pengiriman dapat digunakan; tanpa konfigurasi API mengembalikan 503. Migrasi database harus diterapkan ke setiap environment sebelum fitur digunakan.

Halaman lupa sandi pada login menerima email dan mengirim kode hanya jika email tersebut terhubung ke tepat satu akun aktif. Respons permintaan selalu sama untuk email yang tidak ada, duplikat, atau sedang dalam jeda pengiriman. Pemulihan memakai batas 10 permintaan dan 30 konfirmasi per IP per 15 menit, selain batas kode di atas. Jika email dipakai beberapa akun, admin perlu memperbaiki data email agar pemulihan dapat dilakukan. Perubahan sandi membatalkan sesi akun yang lama.

Login dibatasi 30 percobaan per IP per 15 menit, termasuk login yang berhasil. Saat header `CF-Connecting-IP` tidak tersedia, request berbagi satu batas; deployment melalui proxy lain perlu menyediakan identitas IP yang tepercaya.

Sesi baru disimpan per perangkat dan dicabut saat logout; token yang diterbitkan sebelum migrasi sesi tidak lagi berlaku. Pastikan migrasi diterapkan sebelum versi API ini dijalankan. Perubahan role, permission, dan cabang diterapkan pada request berikutnya di API; tampilan web memperbarui informasi sesi saat refresh token.
