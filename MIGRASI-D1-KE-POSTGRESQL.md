# Rencana, TODO & Dokumentasi Migrasi Cloudflare D1 ke PostgreSQL

Dokumen ini mencatat rencana teknis, checklist (TODO), verifikasi pengujian, rekonsiliasi data, konfigurasi Cloudflare Hyperdrive, serta panduan operasional migrasi database `@bengkel/api` dari **Cloudflare D1 (SQLite)** ke **PostgreSQL 16 (Sumobase)**.

> **Catatan Keamanan Penting:** Kredensial koneksi PostgreSQL (`DATABASE_URL` / password) **tidak pernah disimpan** di file yang di-track Git (`wrangler.toml`, `PROGRESS.md`, `MIGRASI-D1-KE-POSTGRESQL.md`, script migrasi, maupun test). Kredensial lokal hanya disimpan di `apps/api/.dev.vars` (gitignored), sedangkan production menggunakan **Cloudflare Hyperdrive** (atau Worker Secret terenkripsi).  
> **Rekomendasi keamanan pasca-cutover:** Setelah migrasi dan verifikasi production selesai, segera **rotasi password** user PostgreSQL di panel Sumobase lalu perbarui Hyperdrive (`wrangler hyperdrive update`) / `.dev.vars` karena password sempat dikirim melalui riwayat chat.

---

## 1. Ringkasan & Tujuan Migrasi

- **Masalah sebelumnya:** Cloudflare D1 free tier memiliki batas kuota harian `row read`, yang terlewati oleh query/ekspor berulang sehingga endpoint produksi dapat mengalami error limit pembacaan.
- **Target arsitektur baru:**
  - Database utama: **PostgreSQL 16** (hosted di Sumobase, tanpa batas row read/write D1).
  - Driver & ORM: `pg` (`node-postgres`) + `drizzle-orm/node-postgres` dengan `compatibility_flags = ["nodejs_compat"]` pada Cloudflare Workers.
  - Connection pooling di edge: **Cloudflare Hyperdrive** (`env.HYPERDRIVE`, fallback ke `env.DATABASE_URL` untuk lokal / skenario tanpa Hyperdrive, serta `env.__TEST_DB` untuk test suite via `@electric-sql/pglite`).
  - Migrasi data utuh (26 tabel + reset sequence `serial` + verifikasi rekonsiliasi jumlah baris & nominal keuangan).

---

## 2. Plan Teknis Per Fase

### Fase 1 — Persiapan Dependencies & Koneksi Target
- Menambahkan dependency `pg`, serta devDependencies `@types/pg` dan `@electric-sql/pglite` pada `apps/api/package.json`.
- Menyimpan `DATABASE_URL` lokal di `apps/api/.dev.vars` (gitignored) dan placeholder di `apps/api/.dev.vars.example`.
- Memverifikasi konektivitas awal ke PostgreSQL 16.14 (`current_database`, `current_user`, schema `public` kosong).

### Fase 2 — Schema PostgreSQL, Client Wrapper & Baseline Migration
- Membuat `apps/api/src/db/client.ts`:
  - `AppDb`, `createRequestDb(env)`, `queryRows`, `queryFirst`, `getPgErrorCode`.
  - Type parser `pg`: OID `20` (`int8` -> `Number`), OID `1700` (`numeric` hasil `SUM(bigint)` -> `Number`), OID `1184` (`timestamptz` -> UTC ISO string), OID `1114` (`timestamp` -> UTC ISO string).
- Memperbarui `apps/api/src/types/env.ts`: mengganti binding `DB: D1Database` dengan `HYPERDRIVE?: Hyperdrive`, `DATABASE_URL?: string`, `__TEST_DB?: AppDb`, serta menambahkan `db: AppDb` ke `Variables`.
- Menulis ulang seluruh 26 tabel di `apps/api/src/db/schema.ts` menggunakan `drizzle-orm/pg-core` (`serial`, `bigint`, `boolean`, `timestamp with time zone`, partial unique index `setting_values_key_global_idx` & `expenses_wo_income_unique_idx`, serta 18 index performa).
- Mengubah `apps/api/drizzle.config.ts` ke `dialect: "postgresql"`.
- Mengganti histori migrasi SQLite dengan baseline migrasi PostgreSQL (`apps/api/drizzle/0000_perfect_jean_grey.sql` + `meta/`).
- Menulis ulang `apps/api/src/db/seed.sql` dengan sintaks PostgreSQL (`ON CONFLICT ... DO NOTHING`, boolean `true`/`false`, `setval` sequence `branches`, serta seed `__system_automatic_closing__` dan `automatic_closing_config`).

### Fase 3 — Refactor Routes, Services, Middlewares & Helpers
- Memperbarui seluruh helper (`jakarta-date.ts`, `audit.ts`, `storage.ts`), `middlewares/auth.ts`, `index.ts`, dan `worker.ts` agar menggunakan `c.get("db")` / `createRequestDb(env)` dengan cleanup koneksi di blok `finally` serta error handler PG (`503` saat koneksi gagal).
- Mengonversi seluruh 14 modul routes (`apps/api/src/routes/*.ts`) dan 18 modul services (`apps/api/src/services/*.ts`) ke dialek PostgreSQL (`db.transaction`, `ilike`, `to_char(... AT TIME ZONE 'Asia/Jakarta', ...)`, `json_agg(json_build_array(...))`, `RETURNING`, `getPgErrorCode`).

### Fase 4 — Porting Test Suite ke PGlite & Verifikasi Penuh
- Membuat `apps/api/src/test-helpers/pglite.ts` (`createTestPg({ seed })`) menggunakan `@electric-sql/pglite` yang menjalankan migrasi Drizzle PostgreSQL dan optional `seed.sql` per test.
- Mengonversi seluruh 12 file test database/integration/route di `apps/api/src/` (termasuk `routes/routes.test.ts`).
- Menjalankan `tsc --noEmit` untuk `packages/shared`, `apps/api`, dan `apps/web`, serta `vitest run` untuk `apps/api` dan `apps/web` hingga 100% lulus tanpa error.

### Fase 5 — Script Migrasi Schema & Transfer Data SQLite/D1 → PostgreSQL
- Membuat `apps/api/scripts/migrate-pg.mjs` (tabel `schema_migrations` idempoten + eksekusi `drizzle/*.sql` + opsi `--seed`).
- Membuat `apps/api/scripts/migrate-sqlite-to-pg.mjs` (menggunakan `node:sqlite` + `pg`):
  - Menjalankan migrasi PostgreSQL.
  - Menyalin 26 tabel sesuai urutan dependensi Foreign Key di dalam satu transaksi (`TRUNCATE ... RESTART IDENTITY CASCADE`).
  - Mengonversi tipe `boolean` (`0/1` -> `false/true`) dan `timestamp with time zone` SQLite -> UTC ISO string.
  - Mereset seluruh `serial` sequence dengan `setval`.
  - Memverifikasi jumlah baris seluruh 26 tabel serta total nominal keuangan (`work_orders`, `expenses`, `monthly_closings`).
- Memperbarui script `db:migrate`, `db:seed`, `db:migrate:local`, `db:seed:local`, dan `db:migrate:from-sqlite` di `apps/api/package.json`.

### Fase 6 — Ekspor Data D1 & Eksekusi Migrasi Data ke PostgreSQL
- Mencoba ekspor D1 produksi (`wrangler d1 export bengkel-db-prod --env production --remote`).
- Jika kuota D1 produksi mencukupi, impor snapshot produksi ke SQLite sementara dan migrasikan ke PostgreSQL; jika kuota D1 read limit memblokir ekspor, migrasikan dari D1 lokal terbaru (`apps/api/.wrangler/state/v3/d1/miniflare-D1DatabaseObject/*.sqlite`) sambil mempertahankan `bengkel-db-prod` utuh untuk rekonsiliasi selisih data pasca-reset UTC.
- Mencatat hasil rekonsiliasi lengkap ke dokumen ini.

### Fase 7 — Konfigurasi Cloudflare Hyperdrive, Deploy Worker & Verifikasi Live
- Membuat konfigurasi Cloudflare Hyperdrive (`wrangler hyperdrive create bengkel-pg-prod`) dengan connection string dari `.dev.vars` (atau fallback `wrangler secret put DATABASE_URL` jika Hyperdrive tidak kompatibel).
- Memperbarui `apps/api/wrangler.toml`: menambah `compatibility_flags = ["nodejs_compat"]`, mengganti binding `[[d1_databases]]` & `[[env.production.d1_databases]]` dengan `[[env.production.hyperdrive]]`, mempertahankan `R2`, `vars`, dan `crons`.
- Verifikasi `tsc --noEmit`, deploy `bengkel-api-prod` via `wrangler deploy --env production`.
- Verifikasi live endpoint produksi (`GET /api/health`, `POST /api/auth/login` negative tests `401`) serta audit keamanan tidak ada kredensial bocor di file ter-track.
- Memperbarui `MIGRASI-D1-KE-POSTGRESQL.md` dan `PROGRESS.md`.

---

## 3. TODO Checklist Semua Step

### Fase 1 — Persiapan Dependencies & Koneksi
- [x] Install `pg`, `@types/pg`, dan `@electric-sql/pglite` di `apps/api`
- [x] Konfigurasi `DATABASE_URL` di `apps/api/.dev.vars` (gitignored) dan placeholder di `apps/api/.dev.vars.example`
- [x] Verifikasi koneksi langsung ke server PostgreSQL 16.14 target

### Fase 2 — Schema & Drizzle PostgreSQL
- [x] Buat `apps/api/src/db/client.ts` (`AppDb`, `createRequestDb`, `queryRows`, `queryFirst`, `getPgErrorCode`, parsers)
- [x] Update `apps/api/src/types/env.ts` (`HYPERDRIVE`, `DATABASE_URL`, `__TEST_DB`, `db`)
- [x] Konversi seluruh 26 tabel & index di `apps/api/src/db/schema.ts` ke `drizzle-orm/pg-core`
- [x] Update `apps/api/drizzle.config.ts` ke dialect `postgresql` & generate baseline `apps/api/drizzle/0000_perfect_jean_grey.sql`
- [x] Update `apps/api/src/db/seed.sql` ke sintaks PostgreSQL

### Fase 3 — Refactor Backend ke PostgreSQL
- [x] Update helpers (`jakarta-date.ts`, `audit.ts`, `storage.ts`), `middlewares/auth.ts`, `index.ts`, dan `worker.ts`
- [x] Konversi seluruh routes (`apps/api/src/routes/*.ts`) ke PostgreSQL
- [x] Konversi seluruh services (`apps/api/src/services/*.ts`) ke PostgreSQL (`db.transaction`, `ilike`, `to_char`, `json_agg`, `RETURNING`)

### Fase 4 — Porting Test Suite & Verifikasi Lokal
- [x] Buat helper test `apps/api/src/test-helpers/pglite.ts`
- [x] Port seluruh 12 file test DB/integration & `apps/api/src/routes/routes.test.ts` ke PGlite
- [x] Pastikan `tsc --noEmit` (`shared`, `api`, `web`) dan `vitest run` (`api`, `web`) lulus 100%

### Fase 5 — Script Migrasi Schema & Data
- [x] Buat `apps/api/scripts/migrate-pg.mjs` (idempotent `schema_migrations` + optional `--seed`)
- [x] Buat `apps/api/scripts/migrate-sqlite-to-pg.mjs` (transfer 26 tabel, reset sequence, rekonsiliasi baris & keuangan)
- [x] Update scripts DB di `apps/api/package.json`

### Fase 6 — Migrasi Data ke PostgreSQL
- [x] Export D1 production (`bengkel-db-prod`) ke `apps/api/.private/prod-before-pg-cutover.sql` (`work_orders`: 6708, `expenses`: 6362, `monthly_closings`: 55)
- [x] Jalankan migrasi schema + data ke PostgreSQL Sumobase (dengan retry transient `EMAXPOOLSREACHED` di `migrate-pg.mjs`)
- [x] Verifikasi rekonsiliasi 26 tabel, nominal keuangan, dan `setval` sequence tanpa selisih

### Fase 7 — Cloudflare Hyperdrive, Deploy & Dokumentasi Final
- [x] Buat Cloudflare Hyperdrive config (`fb629b98e3a74c34a041281503c18d0f`) dan update `apps/api/wrangler.toml` (`nodejs_compat`, `[[env.production.hyperdrive]]`)
- [x] Deploy `bengkel-api-prod` via `wrangler deploy --config apps/api/wrangler.toml --env production` (Version ID: `b5344093-d42a-493b-8aef-c60e01c3cfd8`)
- [x] Verifikasi live endpoint (`GET /api/health` -> `200`, `POST /api/auth/login` negative tests -> `401`) dan audit keamanan kredensial (`NO_LEAKS`)
- [x] Finalisasi dokumen ini & update `PROGRESS.md`

---

## 4. Dokumentasi Arsitektur & Operasional

### Mekanisme Koneksi Database (`apps/api/src/db/client.ts`)
Urutan resolusi koneksi di `createRequestDb(env)` / middleware `apps/api/src/index.ts`:
1. **`env.__TEST_DB`** (hanya saat testing Vitest dengan PGlite in-memory).
2. **`env.HYPERDRIVE?.connectionString`** (production di Cloudflare Workers; TLS ditangani oleh Hyperdrive, `Pool({ connectionString, max: 2 })`).
3. **`env.DATABASE_URL`** (lokal `.dev.vars` atau fallback Worker Secret; mengaktifkan `ssl: { rejectUnauthorized: false }` otomatis untuk host non-lokal jika tidak ada `sslmode=disable`).
4. Koneksi pool request ditutup otomatis di blok `finally` (`await close()`).

### Perintah Operasional Database
Jalankan dari folder `apps/api/` (atau via `pnpm --filter @bengkel/api ...`):
- `pnpm db:generate` — Generate file SQL migrasi baru dari perubahan `src/db/schema.ts` via Drizzle Kit.
- `pnpm db:migrate` / `pnpm db:migrate:local` — Menerapkan migrasi SQL di `drizzle/` secara idempoten (mencatat histori di tabel `schema_migrations`).
- `pnpm db:seed` / `pnpm db:seed:local` — Menerapkan migrasi + menjalankan `src/db/seed.sql` secara idempoten.
- `pnpm db:migrate:from-sqlite` — Menyalin ulang data dari file SQLite/D1 (opsional `--sqlite <path>`) ke PostgreSQL beserta verifikasi rekonsiliasi.

---

## 5. Log Hasil Eksekusi & Rekonsiliasi

### Hasil Verifikasi Kode & Test (Fase 1–4)
- `tsc --noEmit` (`packages/shared`, `apps/api`, `apps/web`): **0 errors**
- `apps/api` (`vitest run` dengan `@electric-sql/pglite`): **15 test files passed, 86 tests passed**
- `apps/web` (`vitest run`): **10 test files passed, 24 tests passed**

### Sumber & Rekonsiliasi Migrasi Data Produksi (Fase 6)
- Sumber: `wrangler d1 export bengkel-db-prod --env production --remote` -> `apps/api/.private/prod-before-pg-cutover.sql` (seluruh data D1 produksi berhasil diekspor utuh, tidak perlu fallback parsial dari lokal; file sementara `/tmp/prod-snapshot.sqlite` dihapus setelah migrasi selesai; database `bengkel-db-prod` di Cloudflare dibiarkan utuh sebagai backup historis).
- Jumlah baris terverifikasi **100% cocok** across **26 tabel**:
  - `roles`: **4**, `permissions`: **14**, `role_permissions`: **27**, `branches`: **3**, `users`: **9**, `user_branches`: **12**, `user_permissions`: **0**, `auth_sessions`: **3**, `password_change_challenges`: **0**, `password_recovery_rate_limits`: **4**
  - `setting_keys`: **5**, `setting_values`: **1**, `automatic_closing_config`: **1**, `automatic_closing_jobs`: **0**, `allocation_configs`: **0**, `allocation_snapshots`: **0**, `storage_blobs`: **0**, `audit_logs`: **64**
  - `clients`: **644**, `attendances`: **0**, `location_logs`: **0**, `monthly_closings`: **55**, `work_orders`: **6.708**, `work_order_photos`: **0**, `closing_work_order_snapshots`: **6.317**, `expenses`: **6.362**
- Rekonsiliasi nominal keuangan (**100% cocok**):
  - `work_orders`: **6.708** pekerjaan, `SUM(total_amount)` = **Rp1.340.600.000**
  - `expenses`: **6.362** transaksi (`INCOME` = **Rp1.273.650.000**, `EXPENSE` = **Rp200.000**)
  - `monthly_closings`: **55** periode, `SUM(total_jobs)` = **6.317**, `SUM(total_income)` = **Rp1.235.250.000**, `SUM(total_expense)` = **Rp0**, `SUM(net_profit)` = **Rp1.235.250.000**
- Seluruh 16 sequence `serial` di-reset menggunakan `setval`.

### Catatan Pooler & Deployment Produksi Cloudflare (Fase 7)
- Sempat terjadi error sementara Supavisor Sumobase `XX000 (EMAXPOOLSREACHED) max pools count reached` saat koneksi awal; dimitigasi dengan `Pool(..., max: 2)` pada `apps/api/src/db/client.ts` dan `connectPgWithRetry` pada `apps/api/scripts/migrate-pg.mjs` serta pengaktifan **Cloudflare Hyperdrive**.
- Cloudflare Hyperdrive Config (`bengkel-pg-prod`): ID `fb629b98e3a74c34a041281503c18d0f`.
- Konfigurasi Worker (`apps/api/wrangler.toml`): `compatibility_flags = ["nodejs_compat"]`, `[[env.production.hyperdrive]]` binding `HYPERDRIVE`, R2 `PHOTOS_BUCKET`, dan cron `0 17 * * *`.
- Worker Deployment: `bengkel-api-prod` (`km-api.maybeenang.dev`), Version ID `b5344093-d42a-493b-8aef-c60e01c3cfd8`.
- Verifikasi Live Endpoint Produksi:
  - `GET https://km-api.maybeenang.dev/api/health` -> **HTTP 200** `{"ok":true,"service":"@bengkel/api","permissionsCount":14}`
  - `POST https://km-api.maybeenang.dev/api/auth/login` (user tidak ada) -> **HTTP 401** `{"error":"Akun atau sandi salah"}`
  - `POST https://km-api.maybeenang.dev/api/auth/login` (`superadmin`, sandi salah) -> **HTTP 401** `{"error":"Akun atau sandi salah"}`
- Audit kebocoran kredensial pada seluruh repo ter-track: **NO_LEAKS**.
- **Pengingat Keamanan:** Segera rotasi password database PostgreSQL pada panel Sumobase lalu perbarui Hyperdrive (`wrangler hyperdrive update`) dan `apps/api/.dev.vars`.
